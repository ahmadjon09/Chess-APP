//! Native SQLx access to the existing PostgreSQL schema; no new account database.
//! These adapters are not exposed through HTTP until response/auth parity is ready.
use chrono::{DateTime,Utc};
use serde_json::Value;
use sqlx::{postgres::PgPoolOptions,PgPool};
use std::time::Duration;
use uuid::Uuid;

pub struct Store { pool: PgPool }
pub struct NewUser<'a> {
    pub username: &'a str,pub email: &'a str,pub password_hash: Option<&'a str>,
    pub google_sub: Option<&'a str>,pub display_name: &'a str,pub avatar_url: Option<&'a str>,
    pub preferred_lang: &'a str,pub country: Option<&'a str>,
}
pub struct RefreshToken<'a> {
    pub user_id: Uuid,pub hash: &'a str,pub family: Uuid,pub expires_at: DateTime<Utc>,
    pub ip: Option<&'a str>,pub user_agent: &'a str,
}
#[derive(Debug)]
pub enum PurchaseError {AlreadyOwned,InsufficientCoins,Database(sqlx::Error)}
impl From<sqlx::Error> for PurchaseError {fn from(err:sqlx::Error)->Self{Self::Database(err)}}
impl Store {
    pub async fn connect(url: &str) -> Result<Self,sqlx::Error> {
        let pool=PgPoolOptions::new().max_connections(10)
            .idle_timeout(Some(Duration::from_secs(30)))
            .acquire_timeout(Duration::from_secs(10)).connect(url).await?;
        Ok(Self {pool})
    }
    /// Caller owns orderly shutdown. Merely constructing Store never runs DDL.
    pub async fn close(&self) {self.pool.close().await;}
    pub async fn ping(&self) -> Result<(),sqlx::Error> {
        sqlx::query("SELECT 1").execute(&self.pool).await?;Ok(())
    }
    pub async fn user_by_id(&self,id:Uuid)->Result<Option<Value>,sqlx::Error> {
        sqlx::query_scalar("SELECT row_to_json(u) FROM users u WHERE id=$1 LIMIT 1").bind(id).fetch_optional(&self.pool).await
    }
    pub async fn user_by_username(&self,username:&str)->Result<Option<Value>,sqlx::Error> {
        sqlx::query_scalar("SELECT row_to_json(u) FROM users u WHERE username_lower=LOWER($1::text) LIMIT 1").bind(username).fetch_optional(&self.pool).await
    }
    pub async fn user_by_email(&self,email:&str)->Result<Option<Value>,sqlx::Error> {
        sqlx::query_scalar("SELECT row_to_json(u) FROM users u WHERE email=LOWER($1::text) LIMIT 1").bind(email).fetch_optional(&self.pool).await
    }
    pub async fn create_user(&self,user:NewUser<'_>)->Result<Value,sqlx::Error> {
        // Casts intentionally match accountSql.js (varchar/text inference bug).
        sqlx::query_scalar("WITH inserted AS (INSERT INTO users
            (username,username_lower,email,password_hash,google_sub,display_name,avatar_url,role,coins,preferred_lang,country)
            VALUES ($1::text,LOWER($1::text),LOWER($2::text),$3,$4,$5,$6,'user',100,$7,$8)
            RETURNING *) SELECT row_to_json(inserted) FROM inserted")
            .bind(user.username).bind(user.email).bind(user.password_hash).bind(user.google_sub)
            .bind(user.display_name).bind(user.avatar_url).bind(user.preferred_lang).bind(user.country)
            .fetch_one(&self.pool).await
    }
    pub async fn save_refresh(&self,token:RefreshToken<'_>)->Result<(),sqlx::Error> {
        sqlx::query("INSERT INTO refresh_tokens (user_id,token_hash,family_id,expires_at,ip_address,user_agent)
            VALUES ($1,$2,$3,$4,$5,$6)")
            .bind(token.user_id).bind(token.hash).bind(token.family).bind(token.expires_at)
            .bind(token.ip).bind(token.user_agent).execute(&self.pool).await?;Ok(())
    }
    pub async fn refresh_by_hash(&self,hash:&str)->Result<Option<Value>,sqlx::Error> {
        sqlx::query_scalar("SELECT row_to_json(t) FROM refresh_tokens t WHERE token_hash=$1 LIMIT 1")
            .bind(hash).fetch_optional(&self.pool).await
    }
    pub async fn revoke_family(&self,family:Uuid)->Result<(),sqlx::Error> {
        sqlx::query("UPDATE refresh_tokens SET revoked_at=NOW() WHERE family_id=$1 AND revoked_at IS NULL")
            .bind(family).execute(&self.pool).await?;Ok(())
    }
    pub async fn inventory_ids(&self,user:Uuid)->Result<Vec<Uuid>,sqlx::Error> {
        sqlx::query_scalar("SELECT item_id FROM user_inventory WHERE user_id=$1").bind(user).fetch_all(&self.pool).await
    }
    /// Price and slug are read from SQL, not from untrusted HTTP request fields.
    /// Holding the user lock serializes purchases of the same item/account.
    pub async fn purchase(&self,user:Uuid,item:Uuid)->Result<Value,PurchaseError> {
        let mut tx=self.pool.begin().await?;
        let existing:Option<Uuid>=sqlx::query_scalar("SELECT id FROM users WHERE id=$1 FOR UPDATE")
            .bind(user).fetch_optional(&mut *tx).await?;
        if existing.is_none() {return Err(PurchaseError::Database(sqlx::Error::RowNotFound));}
        let owned:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM user_inventory WHERE user_id=$1 AND item_id=$2)")
            .bind(user).bind(item).fetch_one(&mut *tx).await?;
        if owned {return Err(PurchaseError::AlreadyOwned);}
        let (price,slug):(i32,String)=sqlx::query_as("SELECT price_coins,slug FROM shop_items WHERE id=$1 AND is_active=TRUE FOR SHARE")
            .bind(item).fetch_one(&mut *tx).await?;
        let updated:Option<Value>=sqlx::query_scalar("WITH updated AS (UPDATE users SET coins=coins-$2 WHERE id=$1 AND coins >= $2 RETURNING *) SELECT row_to_json(updated) FROM updated")
            .bind(user).bind(price).fetch_optional(&mut *tx).await?;
        let updated=updated.ok_or(PurchaseError::InsufficientCoins)?;
        sqlx::query("INSERT INTO user_inventory (user_id,item_id,price_paid) VALUES ($1,$2,$3)")
            .bind(user).bind(item).bind(price).execute(&mut *tx).await?;
        sqlx::query("INSERT INTO coin_transactions (user_id,amount,reason,metadata) VALUES ($1,$2,'shop_purchase',$3)")
            .bind(user).bind(-price).bind(serde_json::json!({"itemId":item,"slug":slug})).execute(&mut *tx).await?;
        tx.commit().await?;Ok(updated)
    }
}
