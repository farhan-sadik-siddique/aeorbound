export type AttunementCategory = 'likes' | 'habits' | 'comfort' | 'values';

export const ATTUNEMENT_CATEGORIES: ReadonlyArray<{ key: AttunementCategory; label: string }> = [
  { key: 'likes', label: 'Likes' },
  { key: 'habits', label: 'Habits' },
  { key: 'comfort', label: 'Comfort' },
  { key: 'values', label: 'Values' },
];

export interface AttunementQuestion {
  id: string;
  category: AttunementCategory;
  prompt: string;
  options: readonly [string, string, string, string];
}

export const ATTUNEMENT_QUESTIONS: ReadonlyArray<AttunementQuestion> = [
  // LIKES (15: aq_01 to aq_15)
  { id: 'aq_01', category: 'likes', prompt: 'Preferred start to a free morning', options: ['Hot coffee or tea', 'Cold iced drink', 'Light breakfast first', 'Extra hour of sleep'] },
  { id: 'aq_02', category: 'likes', prompt: 'Favorite kind of weekend meal out', options: ['Casual street food', 'Quiet corner cafe', 'Sit-down dinner spot', 'Bakery and pastry run'] },
  { id: 'aq_03', category: 'likes', prompt: 'Ideal movie night genre', options: ['Light comedy', 'Slow drama', 'Mystery or thriller', 'Documentary'] },
  { id: 'aq_04', category: 'likes', prompt: 'Preferred weather for a walk', options: ['Cool overcast breeze', 'Warm late afternoon sun', 'Light passing drizzle', 'Crisp evening air'] },
  { id: 'aq_05', category: 'likes', prompt: 'Go-to dessert pick', options: ['Dark chocolate', 'Fruit-based sweet', 'Ice cream or gelato', 'Warm baked pastry'] },
  { id: 'aq_06', category: 'likes', prompt: 'Favorite background sound while reading', options: ['Total silence', 'Instrumental music', 'Soft rain', 'Light cafe murmur'] },
  { id: 'aq_07', category: 'likes', prompt: 'Best seating choice at a cafe', options: ['Window seat', 'Quiet corner booth', 'Outdoor table', 'Counter near the bar'] },
  { id: 'aq_08', category: 'likes', prompt: 'Favorite type of trip', options: ['Hills or mountains', 'Beach or coast', 'Old city streets', 'Quiet staycation'] },
  { id: 'aq_09', category: 'likes', prompt: 'Preferred savory snack', options: ['Crisp salty chips', 'Roasted nuts', 'Savory crackers', 'Warm fried snack'] },
  { id: 'aq_10', category: 'likes', prompt: 'Most appealing evening activity', options: ['Long unhurried dinner', 'Walk around a neighborhood', 'Board or card game', 'Watching a film together'] },
  { id: 'aq_11', category: 'likes', prompt: 'Gift style most appreciated', options: ['Useful everyday item', 'Handwritten note', 'Shared outing or ticket', 'Small favorite treat'] },
  { id: 'aq_12', category: 'likes', prompt: 'Favorite part of a book or film', options: ['Quiet character moments', 'Sharp dialogue', 'Unexpected plot turns', 'Setting and atmosphere'] },
  { id: 'aq_13', category: 'likes', prompt: 'Preferred beverage on a warm afternoon', options: ['Iced coffee', 'Fresh citrus juice', 'Iced tea', 'Cold sparkling water'] },
  { id: 'aq_14', category: 'likes', prompt: 'Favorite way to spend an unplanned hour', options: ['Reading something long', 'Listening to music', 'Exploring a nearby lane', 'Taking a short nap'] },
  { id: 'aq_15', category: 'likes', prompt: 'Ideal lighting in a living room at night', options: ['Warm dim lamp', 'Soft indirect strip', 'Bright overhead light', 'Natural moonlight only'] },

  // HABITS (15: aq_16 to aq_30)
  { id: 'aq_16', category: 'habits', prompt: 'When waking up on a weekday', options: ['Up on the first alarm', 'One short snooze', 'Checks phone first', 'Sits quietly before moving'] },
  { id: 'aq_17', category: 'habits', prompt: 'How messages get answered during work', options: ['Right away', 'In short breaks', 'Once work wraps up', 'By quick call instead'] },
  { id: 'aq_18', category: 'habits', prompt: 'Approach to packing for a short trip', options: ['Days in advance with a list', 'The evening before', 'Morning of departure', 'Minimal bag, buys extras'] },
  { id: 'aq_19', category: 'habits', prompt: 'Typical timing for dinner', options: ['Early evening', 'Around eight', 'Later at night', 'Varies widely by day'] },
  { id: 'aq_20', category: 'habits', prompt: 'When arriving somewhere new', options: ['Arrives ten minutes early', 'Arrives right on time', 'Arrives a few minutes late', 'Depends on traffic mood'] },
  { id: 'aq_21', category: 'habits', prompt: 'First chore tackled after a busy week', options: ['Laundry', 'Desk or room reset', 'Dishes and kitchen', 'Groceries and errands'] },
  { id: 'aq_22', category: 'habits', prompt: 'Usual way of remembering tasks', options: ['Notes app list', 'Calendar reminders', 'Paper notebook', 'Mental track'] },
  { id: 'aq_23', category: 'habits', prompt: 'How movies get picked at home', options: ['Rewatches a known favorite', 'Follows a trusted tip', 'Reads reviews first', 'Picks quickly by mood'] },
  { id: 'aq_24', category: 'habits', prompt: 'Response when plans change last minute', options: ['Adapts easily', 'Needs ten quiet minutes', 'Prefers a clear backup', 'Checks the schedule first'] },
  { id: 'aq_25', category: 'habits', prompt: 'Preferred rhythm for grocery shopping', options: ['One weekly big trip', 'Small frequent stops', 'Orders online', 'Whenever items run out'] },
  { id: 'aq_26', category: 'habits', prompt: 'Peak hours for deep focus', options: ['Early morning', 'Late morning', 'Afternoon', 'Late night'] },
  { id: 'aq_27', category: 'habits', prompt: 'Usual bedtime winding-down habit', options: ['Reading a few pages', 'Scrolling quietly', 'Watching one episode', 'Just resting in the dark'] },
  { id: 'aq_28', category: 'habits', prompt: 'When learning a new recipe or skill', options: ['Follows steps closely', 'Skims and improvises', 'Watches a short demo', 'Asks someone experienced'] },
  { id: 'aq_29', category: 'habits', prompt: 'Phone battery comfort level', options: ['Always above half', 'Recharges around twenty', 'Waits for the alert', 'Carries a power bank'] },
  { id: 'aq_30', category: 'habits', prompt: 'How weekend plans usually form', options: ['Locked in by Wednesday', 'Decided Friday night', 'Improvised Saturday morning', 'Split between plan and rest'] },

  // COMFORT (15: aq_31 to aq_45)
  { id: 'aq_31', category: 'comfort', prompt: 'First need after a stressful day', options: ['Quiet space alone', 'Long hug and reassurance', 'Venting for ten minutes', 'Hot drink and distraction'] },
  { id: 'aq_32', category: 'comfort', prompt: 'Helpful support during a hard conversation', options: ['Just listening first', 'Calm practical options', 'Clear words of care', 'A short pause to reset'] },
  { id: 'aq_33', category: 'comfort', prompt: 'Best low-energy evening together', options: ['Silent company side by side', 'Familiar show on low volume', 'Early sleep', 'Simple snack and short chat'] },
  { id: 'aq_34', category: 'comfort', prompt: 'Comfort gesture that lands quickest', options: ['Taking a chore off the list', 'Making a warm drink', 'Short thoughtful check-in', 'Sitting nearby without pressure'] },
  { id: 'aq_35', category: 'comfort', prompt: 'Preferred recovery after a crowded event', options: ['Quiet hour alone', 'Debriefing the night together', 'Fresh air walk', 'Straight to bed'] },
  { id: 'aq_36', category: 'comfort', prompt: 'When feeling indecisive and tired', options: ['Pick two options to choose', 'Just decide calmly for both', 'Wait until tomorrow', 'Ask what feels easiest'] },
  { id: 'aq_37', category: 'comfort', prompt: 'Most soothing sensory detail', options: ['Warm blanket', 'Cool fresh air', 'Familiar scent', 'Soft steady sound'] },
  { id: 'aq_38', category: 'comfort', prompt: 'Text message tone during a rough afternoon', options: ['No need to reply right away', 'Short check-in question', 'Light distraction or joke', 'Steady reminder of support'] },
  { id: 'aq_39', category: 'comfort', prompt: 'When under the weather physically', options: ['Warm soup and rest', 'Cold water and dark room', 'Quiet company nearby', 'Left undisturbed to sleep'] },
  { id: 'aq_40', category: 'comfort', prompt: 'Best reset when thoughts loop at night', options: ['Writing thoughts down', 'Talking it through briefly', 'Calming audio or reading', 'Stepping out for water'] },
  { id: 'aq_41', category: 'comfort', prompt: 'Comfort meal priority when drained', options: ['Warm and soupy', 'Familiar childhood dish', 'Sweet snack plus tea', 'Whatever arrives fastest'] },
  { id: 'aq_42', category: 'comfort', prompt: 'Preferred room temperature for resting', options: ['Cool with a thick blanket', 'Mild with a light sheet', 'Noticeably warm', 'Fan on and window open'] },
  { id: 'aq_43', category: 'comfort', prompt: 'How affection feels most natural', options: ['Calm physical closeness', 'Specific spoken appreciation', 'Thoughtful daily actions', 'Uninterrupted time together'] },
  { id: 'aq_44', category: 'comfort', prompt: 'When plans fall apart unexpectedly', options: ['Honest acknowledgment first', 'Quick cozy backup plan', 'Quiet break to reset', 'Gentle humor about it'] },
  { id: 'aq_45', category: 'comfort', prompt: 'Best way to begin a slow Sunday', options: ['No alarm at all', 'Warm drink before speaking', 'Tidy room for ten minutes', 'Simple breakfast together'] },

  // VALUES (15: aq_46 to aq_60)
  { id: 'aq_46', category: 'values', prompt: 'Top priority in everyday teamwork', options: ['Sharing tasks fairly', 'Checking in before acting', 'Keeping promises consistently', 'Giving room to rest'] },
  { id: 'aq_47', category: 'values', prompt: 'Most meaningful part of an apology', options: ['Naming what happened clearly', 'Changed behavior afterwards', 'Listening without defending', 'Giving time to settle'] },
  { id: 'aq_48', category: 'values', prompt: 'Approach to larger spending decisions', options: ['Talk through all numbers first', 'Set a firm budget ceiling', 'Sleep on it for a week', 'Weigh experience over cost'] },
  { id: 'aq_49', category: 'values', prompt: 'What keeps trust strongest long term', options: ['Honesty even when awkward', 'Small daily reliability', 'Respecting private boundaries', 'Staying calm in conflict'] },
  { id: 'aq_50', category: 'values', prompt: 'Balance between closeness and independence', options: ['Lots of shared daily time', 'Clear solo time each week', 'Flexible week by week', 'Together often, quiet inside'] },
  { id: 'aq_51', category: 'values', prompt: 'Preferred style for resolving disagreements', options: ['Talk it out same day', 'Cool off first, then talk', 'Write thoughts before speaking', 'Focus on one concrete step'] },
  { id: 'aq_52', category: 'values', prompt: 'How milestones should be marked', options: ['Simple private dinner', 'Thoughtful letter or note', 'Shared outing or trip', 'Quiet acknowledgment only'] },
  { id: 'aq_53', category: 'values', prompt: 'Most valued trait in a close partner', options: ['Patience under pressure', 'Curiosity and willingness to learn', 'Dependability in details', 'Warmth without judgment'] },
  { id: 'aq_54', category: 'values', prompt: 'Perspective on long-term planning', options: ['Clear five-year goals', 'Flexible yearly themes', 'Season by season', 'Strong habits over rigid plans'] },
  { id: 'aq_55', category: 'values', prompt: 'Meaning of fairness during busy weeks', options: ['Equal hours of effort', 'Whoever has more energy covers', 'Rotating specific chores', 'Talking openly each Sunday'] },
  { id: 'aq_56', category: 'values', prompt: 'Best habit to protect across years', options: ['Regular honest check-ins', 'Eating meals without phones', 'Trying new places monthly', 'Sharing appreciation weekly'] },
  { id: 'aq_57', category: 'values', prompt: 'How hard feedback is best received', options: ['Direct and brief', 'Warm framing with specifics', 'In writing first', 'With a concrete next step'] },
  { id: 'aq_58', category: 'values', prompt: 'Role of family and friends in daily life', options: ['Close and frequent contact', 'Steady scheduled visits', 'Balanced small circle', 'Quiet privacy prioritized'] },
  { id: 'aq_59', category: 'values', prompt: 'Priority when choosing where to live', options: ['Quiet neighborhood', 'Easy commute and access', 'Natural light and space', 'Nearby cafes and parks'] },
  { id: 'aq_60', category: 'values', prompt: 'Core marker of a good year together', options: ['Calm steady daily life', 'Memorable shared trips', 'Personal growth supported', 'Deeper mutual understanding'] },
];
