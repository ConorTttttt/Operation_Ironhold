//! What may be written about players and matches. Every PC checks these rules
//! for itself, so a changed copy of the game cannot get around them.
//!
//! A match has two kinds of record:
//! - `MatchStart` says who plays what, and carries the signature of every
//!   player. Nobody can be put in a match that they did not agree to.
//! - `MatchReport` is one player's word on how it ended. The match counts once
//!   the reports of all its players are the same.
//!
//! The rules cannot tell whether the kills really happened: the host's PC
//! decides those, and players can agree on a made-up score.

pub mod rules;
pub use rules::*;

use hdi::prelude::*;

#[hdk_entry_types]
#[unit_enum(UnitEntryTypes)]
pub enum EntryTypes {
    Profile(Profile),
    MatchStart(MatchStart),
    MatchReport(MatchReport),
}

#[hdk_link_types]
pub enum LinkTypes {
    /// From a player to their profile. The only thing that can be taken back.
    PlayerToProfile,
    /// From each player of a match to its start.
    PlayerToMatch,
    /// From the start of a match to what one player reported.
    MatchToReport,
}

type Checked = Result<(), String>;

/// The signatures are over this text and the terms, so that a signature given
/// for something else never counts for a match.
pub fn signed_part(terms: &MatchTerms) -> (&'static str, &MatchTerms) {
    ("ironhold-match-1", terms)
}

/// Checks a start on its own, whoever wrote it down.
pub fn check_start(start: &MatchStart) -> ExternResult<Checked> {
    if let Err(problem) = start.terms.check() {
        return Ok(Err(problem));
    }
    if start.signatures.len() != start.terms.players.len() {
        return Ok(Err("a match needs the signature of every player".into()));
    }
    for (player, signature) in start.terms.players.iter().zip(&start.signatures) {
        if !verify_signature(player.clone(), signature.clone(), signed_part(&start.terms))? {
            return Ok(Err(format!("{player} did not sign this match")));
        }
    }
    Ok(Ok(()))
}

/// The start with this hash, or why there is none. Waits for it if it has not arrived yet.
fn start_of_match(hash: EntryHash) -> ExternResult<Result<MatchStart, String>> {
    match MatchStart::try_from(must_get_entry(hash)?) {
        Ok(start) => Ok(check_start(&start)?.map(|()| start)),
        Err(_) => Ok(Err("this is not the start of a match".into())),
    }
}

fn check_entry(entry: &EntryTypes, author: &AgentPubKey, at: Timestamp) -> ExternResult<Checked> {
    match entry {
        EntryTypes::Profile(profile) => Ok(profile.check()),
        EntryTypes::MatchStart(start) => {
            if start.terms.seat(author).is_none() {
                return Ok(Err("only a player may record the start of a match".into()));
            }
            if start.terms.starts_after(at) {
                return Ok(Err("a match cannot start in the future".into()));
            }
            check_start(start)
        }
        EntryTypes::MatchReport(report) => Ok(match start_of_match(report.match_hash.clone())? {
            Err(problem) => Err(problem),
            Ok(start) => match start.terms.seat(author) {
                None => Err("only a player may report a match".into()),
                Some(seat) => report.check(&start.terms, seat),
            },
        }),
    }
}

fn check_link(
    link_type: LinkTypes,
    author: &AgentPubKey,
    link: &CreateLinkData,
) -> ExternResult<Checked> {
    let base = link.base_address.clone();
    let target = link.target_address.clone();
    if !link.tag.0.is_empty() {
        return Ok(Err("these links carry no text".into()));
    }
    match link_type {
        LinkTypes::PlayerToProfile => {
            if base.into_agent_pub_key().as_ref() != Some(author) {
                return Ok(Err("a player may only set their own profile".into()));
            }
            let Some(target) = target.into_action_hash() else {
                return Ok(Err("a profile link must lead to a profile".into()));
            };
            let record = must_get_valid_record(target)?;
            Ok(if record.action().author() != author {
                Err("this profile belongs to somebody else".into())
            } else if !matches!(app_entry(&record)?, Some(EntryTypes::Profile(_))) {
                Err("a profile link must lead to a profile".into())
            } else {
                Ok(())
            })
        }
        LinkTypes::PlayerToMatch => {
            let (Some(player), Some(target)) =
                (base.into_agent_pub_key(), target.into_entry_hash())
            else {
                return Ok(Err("a match link must lead from a player to a match".into()));
            };
            Ok(start_of_match(target)?.and_then(|start| {
                if start.terms.seat(&player).is_none() || start.terms.seat(author).is_none() {
                    return Err("only the players of a match may be linked to it".into());
                }
                Ok(())
            }))
        }
        LinkTypes::MatchToReport => {
            let (Some(match_hash), Some(target)) =
                (base.into_entry_hash(), target.into_action_hash())
            else {
                return Ok(Err(
                    "a report link must lead from a match to a report".into()
                ));
            };
            let record = must_get_valid_record(target)?;
            Ok(match app_entry(&record)? {
                Some(EntryTypes::MatchReport(report))
                    if report.match_hash == match_hash && record.action().author() == author =>
                {
                    Ok(())
                }
                _ => Err("a report link must lead to the author's report on that match".into()),
            })
        }
    }
}

fn app_entry(record: &Record) -> ExternResult<Option<EntryTypes>> {
    let (Some(EntryType::App(def)), Some(entry)) =
        (record.action().entry_type(), record.entry().as_option())
    else {
        return Ok(None);
    };
    EntryTypes::deserialize_from_type(def.zome_index, def.entry_index, entry)
}

/// Only the link to one's own profile can be taken back.
fn check_unlink(author: &AgentPubKey, link: ActionHash) -> ExternResult<Checked> {
    let action = must_get_action(link)?;
    let ActionData::CreateLink(data) = &action.action().data else {
        return Ok(Err("there is no link to take back".into()));
    };
    let kind = LinkTypes::from_type(data.zome_index, data.link_type)?;
    Ok(
        if matches!(kind, Some(LinkTypes::PlayerToProfile)) && action.action().author() == author {
            Ok(())
        } else {
            Err("matches and reports cannot be taken back".into())
        },
    )
}

/// Permissions of the app are kept as private entries, and may be revoked.
fn check_delete(deleted: ActionHash) -> ExternResult<Checked> {
    let action = must_get_action(deleted)?;
    Ok(match action.action().entry_type() {
        Some(EntryType::App(_)) => Err("records cannot be deleted".into()),
        _ => Ok(()),
    })
}

fn callback(checked: Checked) -> ExternResult<ValidateCallbackResult> {
    Ok(match checked {
        Ok(()) => ValidateCallbackResult::Valid,
        Err(problem) => ValidateCallbackResult::Invalid(problem),
    })
}

#[hdk_extern]
pub fn validate(op: Op) -> ExternResult<ValidateCallbackResult> {
    callback(match op.flattened::<EntryTypes, LinkTypes>()? {
        FlatOp::CreateEntry(OpEntry::CreateEntry { app_entry, action }) => {
            check_entry(&app_entry, action.author(), action.timestamp())?
        }
        FlatOp::CreateRecord(OpRecord::CreateEntry { app_entry, action }) => {
            check_entry(&app_entry, action.author(), action.timestamp())?
        }
        FlatOp::CreateEntry(OpEntry::UpdateEntry { .. })
        | FlatOp::CreateRecord(OpRecord::UpdateEntry { .. })
        | FlatOp::Update(OpUpdate::Entry { .. }) => Err("records cannot be changed".into()),

        FlatOp::Link(OpLink::CreateLink { link_type, action }) => {
            check_link(link_type, action.author(), &action.data)?
        }
        FlatOp::CreateRecord(OpRecord::CreateLink { link_type, action }) => {
            check_link(link_type, action.author(), &action.data)?
        }
        FlatOp::Link(OpLink::DeleteLink { action, .. }) => {
            check_unlink(action.author(), action.data.link_add_address.clone())?
        }
        FlatOp::CreateRecord(OpRecord::DeleteLink { action, .. }) => {
            check_unlink(action.author(), action.data.link_add_address.clone())?
        }

        FlatOp::Delete(OpDelete { action }) => check_delete(action.data.deletes_address.clone())?,
        FlatOp::CreateRecord(OpRecord::DeleteEntry { action, .. }) => {
            check_delete(action.data.deletes_address.clone())?
        }
        _ => Ok(()),
    })
}
