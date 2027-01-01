//! TEST ONLY. Stands in for a changed copy of the game: it writes whatever it is
//! told, so the tests can show that the rules themselves refuse it.

use hdk::prelude::*;
use ironhold_records_integrity::*;

#[hdk_extern]
pub fn write_profile(profile: Profile) -> ExternResult<ActionHash> {
    create_entry(EntryTypes::Profile(profile))
}

#[hdk_extern]
pub fn write_start(start: MatchStart) -> ExternResult<ActionHash> {
    create_entry(EntryTypes::MatchStart(start))
}

#[hdk_extern]
pub fn write_report(report: MatchReport) -> ExternResult<ActionHash> {
    create_entry(EntryTypes::MatchReport(report))
}

#[derive(Serialize, Deserialize, Debug)]
pub struct WriteLink {
    pub base: AnyLinkableHash,
    pub target: AnyLinkableHash,
    /// 0: profile, 1: match, 2: report.
    pub kind: u8,
    pub tag: Vec<u8>,
}

#[hdk_extern]
pub fn write_link(input: WriteLink) -> ExternResult<ActionHash> {
    let kind = match input.kind {
        0 => LinkTypes::PlayerToProfile,
        1 => LinkTypes::PlayerToMatch,
        _ => LinkTypes::MatchToReport,
    };
    create_link(input.base, input.target, kind, input.tag)
}

#[hdk_extern]
pub fn remove_link(link: ActionHash) -> ExternResult<ActionHash> {
    delete_link(link, GetOptions::local())
}

#[hdk_extern]
pub fn remove_entry(action: ActionHash) -> ExternResult<ActionHash> {
    delete_entry(action)
}

#[derive(Serialize, Deserialize, Debug)]
pub struct Change {
    pub action: ActionHash,
    pub profile: Profile,
}

#[hdk_extern]
pub fn change_profile(input: Change) -> ExternResult<ActionHash> {
    update_entry(input.action, EntryTypes::Profile(input.profile))
}
