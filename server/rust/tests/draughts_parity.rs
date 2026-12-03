use farzin_server::draughts::{self, Move, Outcome, State};
use serde::Deserialize;
#[derive(Deserialize)]
struct Case {state:State,moves:Vec<Move>,outcome:Option<Outcome>,transitions:Vec<Transition>}
#[derive(Deserialize)]
struct Transition {path:Vec<usize>,state:State,notation:String}
#[test]
fn same_moves_outcomes_and_transitions_as_node() {
    let cases:Vec<Case>=serde_json::from_str(include_str!("draughts-parity.json")).unwrap();
    assert!(cases.len()>=100);
    for (i,case) in cases.iter().enumerate() {
        let moves=draughts::legal_moves(&case.state);
        assert_eq!(moves,case.moves,"move order at case {i}");
        assert_eq!(draughts::outcome(&case.state),case.outcome,"outcome at case {i}");
        for transition in &case.transitions {
            assert_eq!(draughts::apply_move(&case.state,&transition.path).unwrap(),transition.state,"transition at case {i}");
            let capture=moves.iter().find(|m|m.path==transition.path).unwrap().captures.len()>0;
            assert_eq!(draughts::notation(&transition.path,capture),transition.notation);
        }
    }
}
