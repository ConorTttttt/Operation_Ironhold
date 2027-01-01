//! The records and the rules that need nothing but the record itself.

use hdi::prelude::*;

pub const MAX_NICKNAME: usize = 24;
pub const MAX_VERSION: usize = 40;
/// Far above any real score. It only keeps nonsense out.
pub const MAX_KILLS: u32 = 1000;
pub const MAX_GUNS: usize = 32;
pub const MAX_GUN_ID: usize = 24;
pub const MAX_MODE_ID: usize = 24;
pub const MAX_PLAYERS: usize = 8;
/// Of a side, in whatever a mode counts: kills, rounds, seconds or waves.
pub const MAX_POINTS: u32 = 100_000;
/// The clocks of two PCs differ.
pub const CLOCK_SKEW_MICROS: i64 = 10 * 60 * 1_000_000;

/// How a player wants to be shown. Everyone on the network can read it, and a
/// copy may stay on other PCs after it is taken back.
#[hdk_entry_helper]
#[derive(Clone, PartialEq, Eq)]
pub struct Profile {
    pub nickname: String,
}

/// Who plays against whom. The rules know this and not the modes themselves, so
/// that the game can get a new mode without a new network.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    /// The players against each other, alone or in two teams.
    Versus,
    /// All of them together against the computer.
    Together,
}

/// What every player signs before a match.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct MatchTerms {
    /// 32 lowercase hex characters, chosen at random by the host.
    pub match_id: String,
    /// The mode's id, such as `duel`. Only its form is checked.
    pub mode: String,
    pub kind: Kind,
    pub game_version: String,
    pub started_at: Timestamp,
    /// In the order of their seats, p1 to p4. The host is first.
    pub players: Vec<AgentPubKey>,
    /// The team of each player, 0 or 1. Empty when there are no teams.
    pub teams: Vec<u8>,
}

/// A match that all its players agreed to play. Any of them may record it.
#[hdk_entry_helper]
#[derive(Clone, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct MatchStart {
    pub terms: MatchTerms,
    /// In the order of the players.
    pub signatures: Vec<Signature>,
}

#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Ending {
    /// Against each other, the points say who won. Together, it is over without a
    /// win or a defeat, and the points say how far they got.
    Finished,
    /// Together: the squad did it.
    Cleared,
    /// Together: it did not.
    Failed,
    /// Somebody left, so there is no result.
    CutShort,
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct MatchResult {
    pub ending: Ending,
    /// In the order of the players. Empty when the match was cut short.
    pub kills: Vec<u32>,
    /// The points of each player's side, in the same order. Not every mode is won by kills.
    pub points: Vec<u32>,
}

/// How many kills one player made with one gun, by the gun's id in the game.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct GunKills {
    pub gun: String,
    pub kills: u32,
}

/// One player's word on how a match ended.
#[hdk_entry_helper]
#[derive(Clone, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct MatchReport {
    pub match_hash: EntryHash,
    pub result: MatchResult,
    /// What the author made their own kills with. The others do not know that, so
    /// it is not part of the result that all have to agree on. It can only divide
    /// up the kills that they did agree on.
    #[serde(default)]
    pub guns: Vec<GunKills>,
}

#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Outcome {
    Won,
    Drew,
    Lost,
    /// Played to the end of a mode that nobody wins or loses.
    Finished,
}

/// Lowercase letters, digits, `-` and `_`, as the game writes its ids.
fn is_id(text: &str, longest: usize) -> bool {
    let plain = |c: u8| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-' || c == b'_';
    !text.is_empty() && text.len() <= longest && text.bytes().all(plain)
}

fn require(ok: bool, problem: &str) -> Result<(), String> {
    ok.then_some(()).ok_or_else(|| problem.into())
}

impl Profile {
    pub fn check(&self) -> Result<(), String> {
        let name = &self.nickname;
        require(
            !name.is_empty() && name.chars().count() <= MAX_NICKNAME,
            "a nickname has 1 to 24 characters",
        )?;
        require(
            name.trim() == name && !name.chars().any(char::is_control),
            "a nickname has no line breaks, and no spaces around it",
        )
    }
}

impl MatchTerms {
    pub fn seat(&self, player: &AgentPubKey) -> Option<usize> {
        self.players.iter().position(|p| p == player)
    }

    pub fn starts_after(&self, at: Timestamp) -> bool {
        self.started_at.as_micros() > at.as_micros().saturating_add(CLOCK_SKEW_MICROS)
    }

    pub fn check(&self) -> Result<(), String> {
        let hex = |c: u8| c.is_ascii_digit() || (b'a'..=b'f').contains(&c);
        require(
            self.match_id.len() == 32 && self.match_id.bytes().all(hex),
            "a match id is 32 lowercase hex characters",
        )?;
        require(
            !self.game_version.is_empty()
                && self.game_version.len() <= MAX_VERSION
                && self.game_version.bytes().all(|c| c.is_ascii_graphic()),
            "a match names the version of the game",
        )?;
        require(
            is_id(&self.mode, MAX_MODE_ID),
            "this is not the id of a mode",
        )?;
        let count = self.players.len();
        require(
            (2..=MAX_PLAYERS).contains(&count),
            "a match has 2 to 8 players",
        )?;
        let distinct = (1..count).all(|i| !self.players[..i].contains(&self.players[i]));
        require(distinct, "nobody can play against themselves")?;
        let sides = self.kind == Kind::Versus
            && self.teams.len() == count
            && self.teams.iter().all(|t| *t < 2)
            && self.teams.contains(&0)
            && self.teams.contains(&1);
        require(
            sides || self.teams.is_empty(),
            "the teams do not fit the match",
        )
    }

    /// Who a player wins and loses with.
    fn side(&self, seat: usize) -> usize {
        match self.kind {
            Kind::Together => 0,
            Kind::Versus => self.teams.get(seat).map_or(seat, |t| *t as usize),
        }
    }
}

impl MatchReport {
    /// The rules for a report by the player in this seat.
    pub fn check(&self, terms: &MatchTerms, seat: usize) -> Result<(), String> {
        self.result.check(terms)?;
        require(self.guns.len() <= MAX_GUNS, "the game has fewer guns")?;
        let mut left = self.result.kills.get(seat).copied().unwrap_or(0);
        for (i, GunKills { gun, kills }) in self.guns.iter().enumerate() {
            require(is_id(gun, MAX_GUN_ID), "this is not the id of a gun")?;
            require(
                self.guns[..i].iter().all(|g| g.gun != *gun),
                "a gun is listed twice",
            )?;
            left = (*kills > 0)
                .then(|| left.checked_sub(*kills))
                .flatten()
                .ok_or("the guns do not fit the player's kills")?;
        }
        Ok(())
    }
}

impl MatchResult {
    pub fn check(&self, terms: &MatchTerms) -> Result<(), String> {
        let fits = match self.ending {
            Ending::Cleared | Ending::Failed => terms.kind == Kind::Together,
            Ending::Finished | Ending::CutShort => true,
        };
        require(fits, "a match of this kind cannot end like that")?;
        let count = match self.ending {
            Ending::CutShort => 0,
            _ => terms.players.len(),
        };
        require(
            self.kills.len() == count && self.points.len() == count,
            "the kills and points do not fit the players",
        )?;
        require(
            self.kills.iter().all(|k| *k <= MAX_KILLS),
            "nobody gets that many kills",
        )?;
        require(
            self.points.iter().all(|p| *p <= MAX_POINTS),
            "nobody gets that many points",
        )?;
        let level =
            |a: usize, b: usize| terms.side(a) != terms.side(b) || self.points[a] == self.points[b];
        require(
            (0..count).all(|a| (0..a).all(|b| level(a, b))),
            "a side has its points together",
        )
    }

    /// How it went for one player. The side with the most points wins, and it is a
    /// draw between sides that share the lead. None when there is no result.
    pub fn outcome(&self, terms: &MatchTerms, seat: usize) -> Option<Outcome> {
        match (self.ending, terms.kind) {
            (Ending::CutShort, _) => None,
            (Ending::Cleared, _) => Some(Outcome::Won),
            (Ending::Failed, _) => Some(Outcome::Lost),
            (Ending::Finished, Kind::Together) => Some(Outcome::Finished),
            (Ending::Finished, Kind::Versus) => {
                let best = self.points.iter().max()?;
                if self.points.get(seat)? < best {
                    return Some(Outcome::Lost);
                }
                let shared = (0..self.points.len())
                    .any(|s| self.points[s] == *best && terms.side(s) != terms.side(seat));
                Some(if shared { Outcome::Drew } else { Outcome::Won })
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Kind::*;
    use Outcome::*;

    fn terms(kind: Kind, count: u8, teams: &[u8]) -> MatchTerms {
        MatchTerms {
            match_id: "0123456789abcdef0123456789abcdef".into(),
            mode: "duel".into(),
            kind,
            game_version: "4.7.1".into(),
            started_at: Timestamp::from_micros(1_800_000_000_000_000),
            players: (0..count)
                .map(|i| AgentPubKey::from_raw_36(vec![i; 36]))
                .collect(),
            teams: teams.into(),
        }
    }

    fn result(ending: Ending, kills: &[u32], points: &[u32]) -> MatchResult {
        MatchResult {
            ending,
            kills: kills.into(),
            points: points.into(),
        }
    }

    fn outcomes(t: &MatchTerms, ending: Ending, points: &[u32]) -> Vec<Option<Outcome>> {
        let result = result(ending, &vec![0; points.len()], points);
        assert_eq!(result.check(t), Ok(()));
        (0..t.players.len()).map(|s| result.outcome(t, s)).collect()
    }

    #[test]
    fn two_to_eight_players_alone_in_teams_or_together() {
        let ok = |kind, count, teams: &[u8]| terms(kind, count, teams).check().is_ok();
        assert!(ok(Versus, 2, &[]) && ok(Versus, 4, &[]) && ok(Together, 3, &[]));
        assert!(!ok(Versus, 1, &[]) && ok(Versus, 8, &[]) && !ok(Versus, 9, &[]));
        assert!(ok(Versus, 4, &[0, 1, 0, 1]) && ok(Versus, 3, &[0, 1, 1]));
        for bad in [&[0][..], &[0, 0, 0, 0], &[0, 1, 2, 1], &[0, 1, 0]] {
            assert!(!ok(Versus, 4, bad));
        }
        assert!(!ok(Together, 4, &[0, 1, 0, 1]));
    }

    #[test]
    fn a_mode_that_the_rules_have_never_heard_of_is_fine() {
        let named = |mode: &str| {
            let mut t = terms(Together, 2, &[]);
            t.mode = mode.into();
            t.check().is_ok()
        };
        assert!(named("stealth") && named("gun_game") && named("king-of-2"));
        assert!(!named("") && !named("Gun game") && !named(&"x".repeat(25)));
    }

    #[test]
    fn nonsense_terms_are_refused() {
        let bad = |change: fn(&mut MatchTerms)| {
            let mut t = terms(Versus, 2, &[]);
            change(&mut t);
            t.check().is_err()
        };
        assert!(bad(|t| t.players[1] = t.players[0].clone()));
        assert!(bad(|t| t.match_id = "ABCDEF".into()));
        assert!(bad(|t| t.match_id = t.match_id.to_uppercase()));
        assert!(bad(|t| t.game_version = String::new()));
        assert!(bad(|t| t.game_version = "a b".into()));
    }

    #[test]
    fn the_points_decide_who_won() {
        let duel = terms(Versus, 2, &[]);
        assert_eq!(
            outcomes(&duel, Ending::Finished, &[10, 7]),
            [Some(Won), Some(Lost)]
        );
        assert_eq!(
            outcomes(&duel, Ending::Finished, &[0, 0]),
            [Some(Drew), Some(Drew)]
        );
        assert_eq!(result(Ending::CutShort, &[], &[]).outcome(&duel, 0), None);

        let teams = terms(Versus, 4, &[0, 1, 0, 1]);
        assert_eq!(
            outcomes(&teams, Ending::Finished, &[4, 2, 4, 2]),
            [Some(Won), Some(Lost), Some(Won), Some(Lost)]
        );
        assert_eq!(
            outcomes(&teams, Ending::Finished, &[3, 3, 3, 3]),
            [Some(Drew); 4]
        );
        let all = terms(Versus, 3, &[]);
        assert_eq!(
            outcomes(&all, Ending::Finished, &[5, 9, 9]),
            [Some(Lost), Some(Drew), Some(Drew)]
        );
        // Holding the point wins, whatever the kills were.
        let held = result(Ending::Finished, &[1, 12, 2, 9], &[100, 63, 100, 63]);
        assert_eq!(held.check(&teams), Ok(()));
        assert_eq!(held.outcome(&teams, 0), Some(Won));
        assert_eq!(held.outcome(&teams, 1), Some(Lost));
    }

    #[test]
    fn together_they_do_it_or_not_or_see_how_far_they_get() {
        let squad = terms(Together, 2, &[]);
        assert_eq!(outcomes(&squad, Ending::Cleared, &[10, 10]), [Some(Won); 2]);
        assert_eq!(outcomes(&squad, Ending::Failed, &[5, 5]), [Some(Lost); 2]);
        assert_eq!(
            outcomes(&squad, Ending::Finished, &[7, 7]),
            [Some(Finished); 2]
        );
    }

    #[test]
    fn results_have_to_fit_the_match() {
        let bad = |t: &MatchTerms, ending, kills: &[u32], points: &[u32]| {
            result(ending, kills, points).check(t).is_err()
        };
        let duel = terms(Versus, 2, &[]);
        assert!(bad(&duel, Ending::Finished, &[10], &[10, 1]));
        assert!(bad(&duel, Ending::Finished, &[10, 1], &[10]));
        assert!(bad(&duel, Ending::Finished, &[10, 5000], &[10, 1]));
        assert!(bad(&duel, Ending::Finished, &[10, 1], &[10, 200_000]));
        assert!(bad(&duel, Ending::Cleared, &[10, 1], &[10, 1]));
        assert!(bad(&duel, Ending::CutShort, &[10, 1], &[]));
        // A team or a squad cannot have two scores.
        let teams = terms(Versus, 4, &[0, 1, 0, 1]);
        assert!(bad(&teams, Ending::Finished, &[0; 4], &[4, 2, 3, 2]));
        let squad = terms(Together, 2, &[]);
        assert!(bad(&squad, Ending::Finished, &[3, 4], &[7, 6]));
    }

    #[test]
    fn guns_only_divide_up_the_authors_own_kills() {
        let duel = terms(Versus, 2, &[]);
        let check = |seat, ending, kills: &[u32], guns: &[(&str, u32)]| {
            let guns = guns.iter().map(|(gun, kills)| GunKills {
                gun: gun.to_string(),
                kills: *kills,
            });
            MatchReport {
                match_hash: EntryHash::from_raw_36(vec![0; 36]),
                result: result(ending, kills, kills),
                guns: guns.collect(),
            }
            .check(&duel, seat)
            .is_ok()
        };
        let ok = |seat, guns: &[(&str, u32)]| check(seat, Ending::Finished, &[10, 7], guns);
        assert!(ok(0, &[]) && ok(0, &[("rifle", 6), ("sa8", 4)]) && ok(0, &[("rifle", 3)]));
        assert!(ok(1, &[("rifle", 7)]) && !ok(1, &[("rifle", 8)]));
        assert!(!ok(0, &[("rifle", 6), ("sa8", 5)]) && !ok(0, &[("rifle", u32::MAX)]));
        assert!(!ok(0, &[("rifle", 1), ("rifle", 1)]) && !ok(0, &[("rifle", 0)]));
        assert!(!ok(0, &[("", 1)]) && !ok(0, &[("My gun!", 1)]));
        assert!(!ok(0, &[(&"x".repeat(25), 1)]));
        assert!(check(0, Ending::CutShort, &[], &[]));
        assert!(!check(0, Ending::CutShort, &[], &[("rifle", 1)]));
    }

    #[test]
    fn nicknames() {
        let ok = |n: &str| Profile { nickname: n.into() }.check().is_ok();
        assert!(ok("Rowan") && ok("Zoë 🦊") && ok(&"ü".repeat(24)));
        assert!(!ok("") && !ok(" Rowan") && !ok("a\nb") && !ok(&"x".repeat(25)));
    }
}
