/** Badges. Checked by Progress; unlocking one gives XP and the pet announces it. */
export interface AchievementDef {
  id: string
  emoji: string
  title: string
  desc: string
  /** Shown as "???" until unlocked. */
  secret?: boolean
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'hatched', emoji: '🥚', title: 'Hatched', desc: 'Welcomed your pet into the world.' },
  { id: 'locked_in', emoji: '🔒', title: 'Locked In', desc: '90 minutes of focus without getting distracted.' },
  { id: 'deep_work', emoji: '🧠', title: 'Deep Work Day', desc: '4 hours of productive time in one day.' },
  { id: 'early_bird', emoji: '🐦', title: 'Early Bird', desc: 'Got to work before 7 AM.' },
  { id: '3am_coder', emoji: '🌙', title: '3AM Coder', desc: 'Productive between 2 and 5 AM. Go to sleep.' },
  { id: 'tab_hoarder', emoji: '🗂️', title: 'Tab Hoarder', desc: 'Switched apps like your life depended on it.' },
  { id: 'touch_grass', emoji: '🌱', title: 'Touch Grass Needed', desc: '3 hours of distractions in one day.' },
  { id: 'doomscroller', emoji: '📱', title: 'Doomscroller', desc: 'One distracting site for over an hour in a day.' },
  { id: 'streak_3', emoji: '🔥', title: 'On Fire', desc: 'A 3-day productive streak.' },
  { id: 'streak_7', emoji: '🏆', title: 'Week Warrior', desc: 'A 7-day productive streak.' },
  { id: 'level_5', emoji: '⭐', title: 'Rising Star', desc: 'Reached level 5.' },
  { id: 'royalty', emoji: '👑', title: 'Royalty', desc: 'Reached level 12 and earned the crown.' },
  { id: 'poke_master', emoji: '👉', title: 'Poke Master', desc: 'Poked the pet 25 times. It noticed.' },
  { id: 'hydrated', emoji: '💧', title: 'Responsible Adult', desc: 'Marked 10 reminders as done.' },
  { id: 'reporter', emoji: '📊', title: 'Report Card', desc: 'Opened your first Roast Report.' },
  { id: 'smoothie', emoji: '🫨', title: 'Smoothie Maker', desc: 'Shook the pet like a cocktail.', secret: true },
  { id: 'wish', emoji: '✨', title: 'Make a Wish', desc: 'Were at your computer at 11:11.', secret: true },
  { id: 'player_one', emoji: '🎮', title: 'Player One', desc: 'Opened a game while the pet was watching.', secret: true },
  { id: 'jealous', emoji: '😤', title: 'Two-Timer', desc: 'Asked another AI for help. The pet saw.', secret: true }
]

export const achievementById = (id: string): AchievementDef | undefined => ACHIEVEMENTS.find((a) => a.id === id)
