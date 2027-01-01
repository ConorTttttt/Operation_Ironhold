//! The records and the rules that need nothing but the record itself.

use hdi::prelude::*;

pub const MAX_NICKNAME: usize = 24;
pub const MAX_VERSION: usize = 40;
/// Far above any real score. It only keeps nonsense out.
pub const MAX_KILLS: u32 = 1000;
pub const MAX_GUNS: usize = 32;
pub const MAX_GUN_ID: usize = 24;
/// The clocks of two PCs differ.
pub const CLOCK_SKEW_MICROS: i64 = 10 * 60 * 1_000_000;

/// How a player wants to be shown. Everyone on the network can read it, and a
/// copy may stay on other PCs after it is taken back.
#[hdk_entry_helper]
#[derive(Clone, PartialEq, Eq)]
pub struct Profile {
    pub nickname: String,
}

/// Practice against bots is missing on purpose: a bot has no key to sign with.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    Duel,
    GunGame,
    Teams,
    FreeForAll,
    Coop,
}

/// What every player signs before a match.
#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct MatchTerms {
    /// 32 lowercase hex characters, chosen at random by the host.
    pub match_id: String,
    pub mode: Mode,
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
    /// The players against each other: the kills say who won.
    Finished,
    /// Co-op: the squad did it.
    Cleared,
    /// Co-op: it did not.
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
        let count = self.players.len();
        let fits = match self.mode {
            Mode::Duel => count == 2,
            Mode::GunGame | Mode::Coop => (2..=4).contains(&count),
            Mode::Teams | Mode::FreeForAll => (3..=4).contains(&count),
        };
        require(fits, "this mode is for another number of players")?;
        let distinct = (1..count).all(|i| !self.players[..i].contains(&self.players[i]));
        require(distinct, "nobody can play against themselves")?;
        let sides = self.teams.len() == count
            && self.teams.iter().all(|t| *t < 2)
            && self.teams.contains(&0)
            && self.teams.contains(&1);
        let teams_fit = match self.mode {
            Mode::Teams => sides,
            Mode::GunGame => sides || self.teams.is_empty(),
            _ => self.teams.is_empty(),
        };
        require(teams_fit, "the teams do not fit this mode")
    }

    fn side(&self, seat: usize) -> usize {
        self.teams.get(seat).map_or(seat, |t| *t as usize)
    }
}

impl MatchReport {
    /// The rules for a report by the player in this seat.
    pub fn check(&self, terms: &MatchTerms, seat: usize) -> Result<(), String> {
        self.result.check(terms)?;
        require(self.guns.len() <= MAX_GUNS, "the game has fewer guns")?;
        let plain = |c: u8| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-' || c == b'_';
        let mut left = self.result.kills.get(seat).copied().unwrap_or(0);
        for (i, GunKills { gun, kills }) in self.guns.iter().enumerate() {
            require(
                !gun.is_empty() && gun.len() <= MAX_GUN_ID && gun.bytes().all(plain),
                "this is not the id of a gun",
            )?;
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
            Ending::Finished => terms.mode != Mode::Coop,
            Ending::Cleared | Ending::Failed => terms.mode == Mode::Coop,
            Ending::CutShort => true,
        };
        require(fits, "a match of this mode cannot end like that")?;
        let count = match self.ending {
            Ending::CutShort => 0,
            _ => terms.players.len(),
        };
        require(
            self.kills.len() == count,
            "the kills do not fit the players",
        )?;
        require(
            self.kills.iter().all(|k| *k <= MAX_KILLS),
            "nobody gets that many kills",
        )
    }

    /// How it went for one player, by the rules the game itself uses: the side
    /// with the most kills wins, and it is a draw between sides that share the
    /// lead. None when there is no result.
    pub fn outcome(&self, terms: &MatchTerms, seat: usize) -> Option<Outcome> {
        match self.ending {
            Ending::CutShort => None,
            Ending::Cleared => Some(Outcome::Won),
            Ending::Failed => Some(Outcome::Lost),
            Ending::Finished => {
                let mut sides = [0u32; 4];
                for (s, kills) in self.kills.iter().enumerate() {
                    sides[terms.side(s)] += kills;
                }
                let best = *sides.iter().max()?;
                let playing = |side: usize| (0..terms.players.len()).any(|s| terms.side(s) == side);
                let ahead = (0..4).filter(|s| playing(*s) && sides[*s] == best).count();
                Some(match (sides[terms.side(seat)] == best, ahead) {
                    (false, _) => Outcome::Lost,
                    (true, 1) => Outcome::Won,
                    (true, _) => Outcome::Drew,
                })
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use Outcome::*;

    fn terms(mode: Mode, count: u8, teams: &[u8]) -> MatchTerms {
        MatchTerms {
            match_id: "0123456789abcdef0123456789abcdef".into(),
            mode,
            game_version: "4.7.1".into(),
            started_at: Timestamp::from_micros(1_800_000_000_000_000),
            players: (0..count)
                .map(|i| AgentPubKey::from_raw_36(vec![i; 36]))
                .collect(),
            teams: teams.into(),
        }
    }

    fn outcomes(t: &MatchTerms, ending: Ending, kills: &[u32]) -> Vec<Option<Outcome>> {
        let result = MatchResult {
            ending,
            kills: kills.into(),
        };
        assert_eq!(result.check(t), Ok(()));
        (0..t.players.len()).map(|s| result.outcome(t, s)).collect()
    }

    #[test]
    fn every_mode_takes_its_number_of_players() {
        let ok = |mode, count, teams: &[u8]| terms(mode, count, teams).check().is_ok();
        assert!(ok(Mode::Duel, 2, &[]) && !ok(Mode::Duel, 1, &[]) && !ok(Mode::Duel, 3, &[]));
        assert!(ok(Mode::GunGame, 2, &[]) && ok(Mode::GunGame, 4, &[0, 0, 1, 1]));
        assert!(ok(Mode::Coop, 2, &[]) && !ok(Mode::Coop, 1, &[]) && !ok(Mode::Coop, 5, &[]));
        assert!(ok(Mode::FreeForAll, 3, &[]) && ok(Mode::FreeForAll, 4, &[]));
        assert!(!ok(Mode::FreeForAll, 4, &[0, 0, 1, 1]));
        assert!(ok(Mode::Teams, 4, &[0, 1, 0, 1]) && ok(Mode::Teams, 3, &[0, 1, 1]));
        for bad in [&[][..], &[0, 0, 0, 0], &[0, 1, 2, 1], &[0, 1, 0]] {
            assert!(!ok(Mode::Teams, 4, bad));
        }
    }

    #[test]
    fn nonsense_terms_are_refused() {
        let bad = |change: fn(&mut MatchTerms)| {
            let mut t = terms(Mode::Duel, 2, &[]);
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
    fn the_kills_decide_who_won() {
        let duel = terms(Mode::Duel, 2, &[]);
        assert_eq!(
            outcomes(&duel, Ending::Finished, &[10, 7]),
            [Some(Won), Some(Lost)]
        );
        assert_eq!(
            outcomes(&duel, Ending::Finished, &[0, 0]),
            [Some(Drew), Some(Drew)]
        );
        assert_eq!(outcomes(&duel, Ending::CutShort, &[]), [None, None]);

        let teams = terms(Mode::Teams, 4, &[0, 1, 0, 1]);
        assert_eq!(
            outcomes(&teams, Ending::Finished, &[1, 12, 19, 7]),
            [Some(Won), Some(Lost), Some(Won), Some(Lost)]
        );
        let all = terms(Mode::FreeForAll, 3, &[]);
        assert_eq!(
            outcomes(&all, Ending::Finished, &[5, 9, 9]),
            [Some(Lost), Some(Drew), Some(Drew)]
        );
        let coop = terms(Mode::Coop, 2, &[]);
        assert_eq!(
            outcomes(&coop, Ending::Cleared, &[4, 6]),
            [Some(Won), Some(Won)]
        );
        assert_eq!(
            outcomes(&coop, Ending::Failed, &[4, 1]),
            [Some(Lost), Some(Lost)]
        );
    }

    #[test]
    fn results_have_to_fit_the_match() {
        let bad = |t: &MatchTerms, ending, kills: &[u32]| {
            MatchResult {
                ending,
                kills: kills.into(),
            }
            .check(t)
            .is_err()
        };
        let duel = terms(Mode::Duel, 2, &[]);
        assert!(bad(&duel, Ending::Finished, &[10]));
        assert!(bad(&duel, Ending::Finished, &[10, 5000]));
        assert!(bad(&duel, Ending::Cleared, &[10, 1]));
        assert!(bad(&duel, Ending::CutShort, &[10, 1]));
        assert!(bad(&terms(Mode::Coop, 2, &[]), Ending::Finished, &[10, 1]));
    }

    #[test]
    fn guns_only_divide_up_the_authors_own_kills() {
        let duel = terms(Mode::Duel, 2, &[]);
        let check = |seat, ending, kills: &[u32], guns: &[(&str, u32)]| {
            let guns = guns.iter().map(|(gun, kills)| GunKills {
                gun: gun.to_string(),
                kills: *kills,
            });
            MatchReport {
                match_hash: EntryHash::from_raw_36(vec![0; 36]),
                result: MatchResult {
                    ending,
                    kills: kills.into(),
                },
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
