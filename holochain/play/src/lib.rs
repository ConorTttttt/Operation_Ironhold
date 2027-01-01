//! The network that a party has for Ironhold in Game Hub. It only says who is in
//! the game, which the hub checks before it connects two players. Nothing may be
//! written to it: results go to `records`, and play goes from player to player.

use hdi::prelude::*;

#[hdk_extern]
pub fn validate(op: Op) -> ExternResult<ValidateCallbackResult> {
    Ok(match op.flattened::<(), ()>()? {
        FlatOp::CreateEntry(OpEntry::CreateAgent { .. })
        | FlatOp::CreateEntry(OpEntry::CreateCapClaim { .. })
        | FlatOp::CreateEntry(OpEntry::CreateCapGrant { .. })
        | FlatOp::CreateRecord(OpRecord::CreateAgent { .. })
        | FlatOp::CreateRecord(OpRecord::CreateCapClaim { .. })
        | FlatOp::CreateRecord(OpRecord::CreateCapGrant { .. })
        | FlatOp::CreateRecord(OpRecord::Dna { .. })
        | FlatOp::CreateRecord(OpRecord::AgentValidationPkg { .. })
        | FlatOp::CreateRecord(OpRecord::InitZomesComplete { .. })
        | FlatOp::AgentActivity(_) => ValidateCallbackResult::Valid,
        _ => ValidateCallbackResult::Invalid("nothing is kept in this network".into()),
    })
}
