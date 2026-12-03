//! Russian 8x8 rules, preserving checkersRules.cjs move order and JSON shape.
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

const DIRECTIONS: [(i32,i32);4] = [(-1,-1),(-1,1),(1,-1),(1,1)];
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct State {
    pub board: Vec<Option<char>>,
    pub turn: char,
    pub quiet: u32,
    pub positions: BTreeMap<String,u32>,
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Move {
    pub path: Vec<usize>,
    pub captures: Vec<usize>,
    pub piece: char,
}
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Outcome { pub result: String, pub reason: String }
fn king(p: char) -> bool { p == 'W' || p == 'B' }
pub fn side_of(piece: Option<char>) -> Option<char> { piece.map(|p| if p.eq_ignore_ascii_case(&'w') {'w'} else {'b'}) }
pub fn other(side: char) -> char { if side == 'w' {'b'} else {'w'} }
fn crown(p: char, row: i32) -> char { match (p,row) { ('w',0)=>'W',('b',7)=>'B',_=>p } }
fn inside(r: i32,c: i32) -> bool { (0..8).contains(&r) && (0..8).contains(&c) }
fn position_key(board: &[Option<char>], turn: char) -> String {
    let mut key=board.iter().map(|p|p.map(|c|c.to_string()).unwrap_or_default()).collect::<Vec<_>>().join(".");
    key.push(':');key.push(turn);key
}
pub fn initial_state() -> State {
    let mut board=vec![None;64];
    for r in 0..8 { for c in 0..8 { if (r+c)%2 == 1 {
        board[r*8+c]=if r<3 {Some('b')} else if r>4 {Some('w')} else {None};
    } } }
    let positions=BTreeMap::from([(position_key(&board,'w'),1)]);
    State {board,turn:'w',quiet:0,positions}
}
fn jumps(turn: char,at: usize,piece: char,path: Vec<usize>,taken: Vec<usize>,cells: &[Option<char>],result: &mut Vec<Move>) {
    let mut found=false;
    for (dr,dc) in DIRECTIONS {
        let (mut r,mut c)=(at as i32/8+dr,at as i32%8+dc);
        let mut target=None;
        while inside(r,c) {
            let idx=(r*8+c) as usize;
            if let Some(occupant)=cells[idx] {
                if target.is_some() || side_of(Some(occupant))==Some(turn) || taken.contains(&idx) {break;}
                target=Some(idx);
            } else if let Some(target_idx)=target {
                found=true;
                let mut next=cells.to_vec();next[at]=None;
                let promoted=crown(piece,r);next[idx]=Some(promoted);
                let mut next_path=path.clone();next_path.push(idx);
                let mut next_taken=taken.clone();next_taken.push(target_idx);
                jumps(turn,idx,promoted,next_path,next_taken,&next,result);
                if !king(piece) {break;}
            } else if !king(piece) {break;}
            if !king(piece) && target.is_none() {break;}
            r+=dr;c+=dc;
        }
    }
    if !found && !taken.is_empty() {result.push(Move {path,captures:taken,piece});}
}
pub fn legal_moves(state: &State) -> Vec<Move> {
    // This is an internal trusted-state boundary, not a network deserializer.
    if state.board.len()!=64 {return Vec::new();}
    let mut captures=Vec::new();
    for at in 0..64 {if side_of(state.board[at])==Some(state.turn) {
        jumps(state.turn,at,state.board[at].unwrap(),vec![at],Vec::new(),&state.board,&mut captures);
    }}
    if !captures.is_empty() {return captures;}
    let mut moves=Vec::new();
    for at in 0..64 {
        if side_of(state.board[at])!=Some(state.turn) {continue;}
        let piece=state.board[at].unwrap();
        for (dr,dc) in DIRECTIONS {
            if !king(piece) && dr!=if state.turn=='w' {-1} else {1} {continue;}
            let (mut r,mut c)=(at as i32/8+dr,at as i32%8+dc);
            while inside(r,c) && state.board[(r*8+c) as usize].is_none() {
                moves.push(Move {path:vec![at,(r*8+c) as usize],captures:vec![],piece:crown(piece,r)});
                if !king(piece) {break;}
                r+=dr;c+=dc;
            }
        }
    }
    moves
}
pub fn apply_move(state: &State,path: &[usize]) -> Result<State,&'static str> {
    if path.len()<2 || path.len()>33 || path.iter().any(|&i|i>=64) {return Err("INVALID_MOVE");}
    let chosen=legal_moves(state).into_iter().find(|m|m.path==path).ok_or("ILLEGAL_MOVE")?;
    let before=state.board[path[0]].ok_or("ILLEGAL_MOVE")?;
    let mut board=state.board.clone();board[path[0]]=None;
    for at in &chosen.captures {board[*at]=None;}
    board[*path.last().unwrap()]=Some(chosen.piece);
    let turn=other(state.turn);
    let quiet=if !chosen.captures.is_empty() || !king(before) {0} else {state.quiet+1};
    let mut positions=if quiet==0 {BTreeMap::new()} else {state.positions.clone()};
    *positions.entry(position_key(&board,turn)).or_insert(0)+=1;
    Ok(State {board,turn,quiet,positions})
}
pub fn outcome(state: &State) -> Option<Outcome> {
    let pair=if legal_moves(state).is_empty() {Some((if state.turn=='w' {"0-1"} else {"1-0"},"no_moves"))}
    else if state.positions.values().any(|&n|n>=3) {Some(("1/2-1/2","repetition"))}
    else if state.quiet>=30 {Some(("1/2-1/2","no_progress"))} else {None};
    pair.map(|(result,reason)|Outcome {result:result.into(),reason:reason.into()})
}
pub fn notation(path: &[usize],capture: bool) -> String {
    path.iter().map(|i|format!("{}{}",(b'a'+(i%8) as u8) as char,8-i/8)).collect::<Vec<_>>().join(if capture {":"} else {"-"})
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn opening_and_invalid_move() {
        let state=initial_state();assert_eq!(legal_moves(&state).len(),7);
        assert_eq!(apply_move(&state,&[64,1]),Err("INVALID_MOVE"));
        assert_eq!(apply_move(&state,&[0,1]),Err("ILLEGAL_MOVE"));
        assert_eq!(state.turn,'w');assert_eq!(notation(&[40,33],false),"a3-b4");
    }
}
