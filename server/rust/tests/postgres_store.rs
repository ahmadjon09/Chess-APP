//! Runs only against an explicitly disposable database, never DATABASE_URL.
use farzin_server::{auth,postgres::{Store,NewUser,RefreshToken,PurchaseError}};
use uuid::Uuid;
#[tokio::test]
#[ignore = "requires disposable TEST_DATABASE_URL, exercised by Rust CI"]
async fn existing_schema_accounts_sessions_and_inventory() {
    let url=std::env::var("TEST_DATABASE_URL").expect("set disposable TEST_DATABASE_URL");
    let pool=sqlx::PgPool::connect(&url).await.unwrap();
    sqlx::raw_sql(include_str!("../../schema.sql")).execute(&pool).await.unwrap();
    let store=Store::connect(&url).await.unwrap();store.ping().await.unwrap();
    let name=format!("rust_{}",&Uuid::new_v4().simple().to_string()[..12]);
    let email=format!("{name}@example.invalid");
    let user=store.create_user(NewUser {username:&name,email:&email,password_hash:Some("existing-hash"),google_sub:None,
        display_name:"Rust test",avatar_url:None,preferred_lang:"uz",country:Some("UZ")}).await.unwrap();
    let id=Uuid::parse_str(user["id"].as_str().unwrap()).unwrap();
    assert_eq!(user["coins"],100);assert_eq!(user["rating"].as_f64(),Some(400.0));
    assert_eq!(store.user_by_username(&name.to_uppercase()).await.unwrap().unwrap()["id"],user["id"]);
    assert_eq!(store.user_by_email(&email.to_uppercase()).await.unwrap().unwrap()["id"],user["id"]);
    let family=Uuid::new_v4();let hash=auth::sha256("test-session-token");
    store.save_refresh(RefreshToken {user_id:id,hash:&hash,family,expires_at:chrono::Utc::now()+chrono::Duration::days(1),ip:None,user_agent:"Rust contract test"}).await.unwrap();
    assert!(store.refresh_by_hash(&hash).await.unwrap().unwrap()["revoked_at"].is_null());
    store.revoke_family(family).await.unwrap();
    assert!(!store.refresh_by_hash(&hash).await.unwrap().unwrap()["revoked_at"].is_null());
    let item:Uuid=sqlx::query_scalar("INSERT INTO shop_items (slug,type,name_uz,name_ru,name_en,price_coins) VALUES ($1,'frame','Frame','Frame','Frame',20) RETURNING id")
        .bind(&name).fetch_one(&pool).await.unwrap();
    let updated=store.purchase(id,item).await.unwrap();assert_eq!(updated["coins"],80);
    assert_eq!(store.inventory_ids(id).await.unwrap(),vec![item]);
    assert!(matches!(store.purchase(id,item).await,Err(PurchaseError::AlreadyOwned)));
    // The Rust adapter never creates a competing schema or updates human ratings.
    assert_eq!(store.user_by_id(id).await.unwrap().unwrap()["rating"].as_f64(),Some(400.0));
    sqlx::query("DELETE FROM users WHERE id=$1").bind(id).execute(&pool).await.unwrap();
    sqlx::query("DELETE FROM shop_items WHERE id=$1").bind(item).execute(&pool).await.unwrap();
    store.close().await;pool.close().await;
}
