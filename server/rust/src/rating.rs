//! Exact single-opponent Glicko-2 algorithm and bounds from server.js.
use serde::{Deserialize,Serialize};
const SCALE:f64=173.7178;
const TAU:f64=0.5;
#[derive(Clone,Debug,Deserialize,Serialize)]
#[serde(rename_all="camelCase")]
pub struct Rating {pub rating:f64,pub rating_deviation:f64,pub volatility:f64}
fn g(phi:f64)->f64 {1.0/(1.0+3.0*phi*phi/std::f64::consts::PI.powi(2)).sqrt()}
pub fn single(player:&Rating,opponent:&Rating,score:f64)->Rating {
    let mu=(player.rating-1500.0)/SCALE;let phi=player.rating_deviation/SCALE;
    let sigma=if player.volatility==0.0 {0.06} else {player.volatility};
    let mu_j=(opponent.rating-1500.0)/SCALE;let phi_j=opponent.rating_deviation/SCALE;
    let g_j=g(phi_j);let e_j=1.0/(1.0+(-g_j*(mu-mu_j)).exp());
    let v=1.0/(g_j*g_j*e_j*(1.0-e_j));let delta=v*g_j*(score-e_j);
    let a=(sigma*sigma).ln();
    let f=|x:f64| {let ex=x.exp();ex*(delta*delta-phi*phi-v-ex)/(2.0*(phi*phi+v+ex).powi(2))-(x-a)/(TAU*TAU)};
    let mut left=a;
    let mut right=if delta*delta>phi*phi+v {(delta*delta-phi*phi-v).ln()} else {
        let mut k=1;while f(a-k as f64*TAU)<0.0 && k<50 {k+=1;}a-k as f64*TAU
    };
    let mut f_left=f(left);let mut f_right=f(right);let mut guard=0;
    while (right-left).abs()>1e-6 && guard<40 {
        guard+=1;let c=left+(left-right)*f_left/(f_right-f_left);let f_c=f(c);
        if f_c*f_right<=0.0 {left=right;f_left=f_right;} else {f_left/=2.0;}
        right=c;f_right=f_c;
    }
    let volatility=(left/2.0).exp();let phi_star=(phi*phi+volatility*volatility).sqrt();
    let new_phi=1.0/(1.0/(phi_star*phi_star)+1.0/v).sqrt();
    let new_mu=mu+new_phi*new_phi*g_j*(score-e_j);
    Rating {rating:(new_mu*SCALE+1500.0).clamp(100.0,3400.0),rating_deviation:(new_phi*SCALE).clamp(35.0,350.0),volatility}
}
