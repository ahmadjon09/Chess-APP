//! Native crypto/session primitives for existing Node JWT and bcrypt credentials.
//! HTTP login/refresh are not wired until full payload and rotation parity passes.
use jsonwebtoken::{Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

pub const ACCESS_TTL: u64 = 15 * 60;
pub const REFRESH_TTL: u64 = 30 * 24 * 60 * 60;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Claims {
    pub sub: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub role: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub username: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fid: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub jti: Option<String>,
    pub typ: String,
    pub iat: u64,
    pub exp: u64,
}

pub struct Tokens { access: Vec<u8>, refresh: Vec<u8> }
impl Tokens {
    /// Secrets are passed by the caller; no production defaults or secret logging.
    pub fn new(access: String, refresh: String) -> Result<Self, &'static str> {
        if access.is_empty() || refresh.is_empty() { return Err("MISSING_JWT_SECRET"); }
        Ok(Self {access:access.into_bytes(),refresh:refresh.into_bytes()})
    }
    pub fn access(&self, id: &str, role: &str, username: &str, now: u64) -> Result<String,jsonwebtoken::errors::Error> {
        let claims=Claims {sub:id.into(),role:Some(role.into()),username:Some(username.into()),
            fid:None,jti:None,typ:"access".into(),iat:now,exp:now+ACCESS_TTL};
        jsonwebtoken::encode(&Header::new(Algorithm::HS256),&claims,&EncodingKey::from_secret(&self.access))
    }
    pub fn refresh(&self,id: &str,family: Uuid,now: u64) -> Result<String,jsonwebtoken::errors::Error> {
        let claims=Claims {sub:id.into(),role:None,username:None,fid:Some(family.to_string()),
            jti:Some(Uuid::new_v4().to_string()),typ:"refresh".into(),iat:now,exp:now+REFRESH_TTL};
        jsonwebtoken::encode(&Header::new(Algorithm::HS256),&claims,&EncodingKey::from_secret(&self.refresh))
    }
    pub fn verify_access(&self,token: &str) -> Result<Claims,&'static str> {
        let claims=verify(token,&self.access).map_err(|_|"TOKEN_EXPIRED_OR_INVALID")?;
        if claims.typ!="access" {return Err("INVALID_TOKEN_TYPE");}
        Ok(claims)
    }
    pub fn verify_refresh(&self,token: &str) -> Result<Claims,&'static str> {
        let claims=verify(token,&self.refresh).map_err(|_|"INVALID_REFRESH_TOKEN")?;
        if claims.typ!="refresh" || claims.fid.as_ref().and_then(|f|Uuid::parse_str(f).ok()).is_none() {
            return Err("INVALID_REFRESH_TOKEN");
        }
        Ok(claims)
    }
}
fn verify(token: &str,secret: &[u8]) -> Result<Claims,jsonwebtoken::errors::Error> {
    let mut validation=Validation::new(Algorithm::HS256);
    // Node jsonwebtoken does not allow the default Rust library's 60s clock grace.
    validation.leeway=0;
    Ok(jsonwebtoken::decode::<Claims>(token,&DecodingKey::from_secret(secret),&validation)?.claims)
}
pub fn sha256(value: &str) -> String { format!("{:x}",Sha256::digest(value.as_bytes())) }
pub fn bearer(header: Option<&str>) -> Option<&str> {
    header.and_then(|s|s.strip_prefix("Bearer ")).map(str::trim).filter(|s|!s.is_empty())
}
/// JS bcrypt uses the first 72 UTF-8 bytes (password limit remains 128 UTF-16 units).
/// CPU work never runs on the async executor's request thread.
pub async fn password_matches(password: String,hash: String) -> Result<bool,tokio::task::JoinError> {
    tokio::task::spawn_blocking(move || bcrypt::verify(password.as_bytes(),&hash).unwrap_or(false)).await
}
pub async fn hash_password(password: String) -> Result<Result<String,bcrypt::BcryptError>,tokio::task::JoinError> {
    tokio::task::spawn_blocking(move || bcrypt::hash(password.as_bytes(),12)).await
}

/// Same cookie scope/security policy as app.py's Node upstream, including cross-TLD clients.
/// Configuration is trusted deployment input, never request-supplied cookie domains.
pub struct CookiePolicy {pub production: bool,pub domain: Option<String>}
impl CookiePolicy {
    pub fn refresh(&self,token: &str,https: bool,origin: Option<&str>,clear: bool) -> String {
        let cross=origin.is_some_and(|s|!s.is_empty()&&!s.contains("localhost"))&&self.domain.is_none();
        let mut cookie=format!("farzin_rt={}; Path=/api/auth; HttpOnly; SameSite={}",if clear {""} else {token},if cross {"None"} else {"Lax"});
        if https||self.production||cross {cookie.push_str("; Secure");}
        if let Some(domain)=&self.domain {cookie.push_str("; Domain=");cookie.push_str(domain);}
        if clear {cookie.push_str("; Expires=Thu, 01 Jan 1970 00:00:00 GMT");}
        else {cookie.push_str(&format!("; Max-Age={REFRESH_TTL}"));}
        cookie
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn tokens() -> Tokens {Tokens::new("access-test-secret".into(),"refresh-test-secret".into()).unwrap()}
    #[test]
    fn types_expiry_signature_and_hash() {
        let now=std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs();
        let tokens=tokens();let access=tokens.access("id","user","name",now).unwrap();
        assert_eq!(tokens.verify_access(&access).unwrap().username.as_deref(),Some("name"));
        assert!(tokens.verify_refresh(&access).is_err());
        let refresh=tokens.refresh("id",Uuid::new_v4(),now).unwrap();
        assert_eq!(tokens.verify_refresh(&refresh).unwrap().typ,"refresh");
        assert!(tokens.verify_access(&refresh).is_err());
        assert!(tokens.verify_access(&tokens.access("id","user","name",0).unwrap()).is_err());
        assert!(tokens.verify_access(&(access+"x")).is_err());
        assert_eq!(sha256("abc"),"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assert_eq!(bearer(Some("Bearer abc ")),Some("abc"));assert_eq!(bearer(Some("Basic abc")),None);
    }
    #[test]
    fn cross_site_and_clear_cookie_policy() {
        let policy=CookiePolicy {production:false,domain:None};
        let cookie=policy.refresh("token",false,Some("https://app.pages.dev"),false);
        assert!(cookie.contains("SameSite=None"));assert!(cookie.contains("; Secure"));
        assert!(cookie.contains("HttpOnly"));assert!(cookie.contains("Path=/api/auth"));
        let local=policy.refresh("token",false,Some("http://localhost:5173"),false);
        assert!(local.contains("SameSite=Lax"));assert!(!local.contains("Secure"));
        let clear=policy.refresh("ignored",false,None,true);
        assert!(clear.contains("farzin_rt=;"));assert!(clear.contains("1970"));assert!(!clear.contains("ignored"));
    }
}
