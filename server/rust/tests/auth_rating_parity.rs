use farzin_server::{auth::{self,Tokens},rating::{self,Rating}};
use serde::Deserialize;
#[derive(Deserialize)]
struct Case {player:Rating,opponent:Rating,score:f64,result:Rating}
#[test]
fn glicko_matches_node_reference() {
    let cases:Vec<Case>=serde_json::from_str(include_str!("rating-parity.json")).unwrap();
    assert_eq!(cases.len(),120);
    for case in cases {
        let actual=rating::single(&case.player,&case.opponent,case.score);
        for (a,b) in [(actual.rating,case.result.rating),(actual.rating_deviation,case.result.rating_deviation),(actual.volatility,case.result.volatility)] {
            assert!((a-b).abs()<1e-8,"Rust {a}, Node {b}");
        }
    }
}
#[derive(Deserialize)]
#[serde(rename_all="camelCase")]
struct Credentials {password:String,hash:String,access_secret:String,refresh_secret:String,access:String,refresh:String}
#[tokio::test]
async fn reads_existing_node_access_refresh_and_password_hash() {
    let creds:Credentials=serde_json::from_str(include_str!("auth-parity.json")).unwrap();
    let tokens=Tokens::new(creds.access_secret,creds.refresh_secret).unwrap();
    let access=tokens.verify_access(&creds.access).unwrap();
    assert_eq!(access.sub,"test-user");assert_eq!(access.username.as_deref(),Some("Test_User"));
    let refresh=tokens.verify_refresh(&creds.refresh).unwrap();
    assert_eq!(refresh.fid.as_deref(),Some("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"));
    assert!(tokens.verify_access(&creds.refresh).is_err());
    assert!(auth::password_matches(creds.password,creds.hash.clone()).await.unwrap());
    assert!(!auth::password_matches("wrong".into(),creds.hash).await.unwrap());
}
