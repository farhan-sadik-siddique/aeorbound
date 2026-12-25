import type { GuideDocument } from '../../features/library/types';

export const EN_GUIDES: ReadonlyArray<GuideDocument> = [
  {
    id: 'menstrual-cycle',
    title: 'Understanding the menstrual cycle as a partner',
    summary:
      'Basic physiology, typical cycle variation, and practical ways to be considerate without making assumptions.',
    last_reviewed: '2026-12-25',
    reviewed_by_clinician: false,
    translation_status: 'reviewed',
    sources: [
      {
        label: 'Periods and fertility in the menstrual cycle',
        url: 'https://www.nhs.uk/conditions/periods/fertility-in-the-menstrual-cycle/',
        publisher: 'NHS',
      },
      {
        label: 'Irregular periods',
        url: 'https://www.nhs.uk/conditions/irregular-periods/',
        publisher: 'NHS',
      },
    ],
    what_this_is_not:
      'This is educational information for partners, not medical advice, diagnosis, contraception guidance, or fertility advice. Calendar estimates vary from person to person and cycle to cycle.',
    body: `## Typical cycle range

The menstrual cycle is counted from the first day of one period to the day before the next period starts. According to the NHS, a typical cycle lasts between 21 and 35 days, with an average length of around 28 days. Bleeding usually lasts between 2 and 7 days, with average blood loss between 20 and 90 ml.

Variation is normal. Even in the same person, cycle length can shift slightly across months because of sleep changes, stress, illness, travel, or hormonal factors.

## How ovulation fits in

Ovulation is the release of an egg from an ovary. The NHS notes that ovulation usually happens about 10 to 16 days before the next period begins, rather than strictly on day 14 of every cycle. Sperm can survive for up to 7 days inside the reproductive tract, which is why fertile days depend on actual ovulation timing and not just a calendar guess.

Calendar tracking should never be relied on as contraception or as proof of when ovulation occurred.

## Symptoms and energy across the month

Different people experience very different physical and emotional symptoms before and during a period. Some feel cramps, headaches, fatigue, bloating, or lower mood; others notice relatively little change.

- Ask what actually helps rather than assuming every mood shift is tied to a cycle.
- Notice practical patterns together only if your partner invites that conversation.
- Avoid dismissing frustration or disagreement by blaming it on hormones.

## When to suggest medical advice

The NHS advises checking with a doctor if periods suddenly stop, become much heavier, cause severe pain that interrupts daily routines, or regularly fall shorter than 21 days or longer than 35 days. Offer to help keep notes or attend an appointment if your partner wants company.`,
  },
  {
    id: 'irregular-cycles',
    title: 'Irregular cycles',
    summary:
      'What counts as an irregular cycle, common contributing factors, and why calendar predictions should pause when timing varies widely.',
    last_reviewed: '2026-12-25',
    reviewed_by_clinician: false,
    translation_status: 'reviewed',
    sources: [
      {
        label: 'Irregular periods',
        url: 'https://www.nhs.uk/conditions/irregular-periods/',
        publisher: 'NHS',
      },
      {
        label: 'Periods and fertility in the menstrual cycle',
        url: 'https://www.nhs.uk/conditions/periods/fertility-in-the-menstrual-cycle/',
        publisher: 'NHS',
      },
    ],
    what_this_is_not:
      'This is educational information for partners, not a diagnosis or treatment plan. Irregular bleeding can have many causes that only a clinician can assess.',
    body: `## What irregular means

The NHS describes cycles as irregular when the gap between periods keeps changing, arrives in fewer than 21 days, or takes longer than 35 days. Bleeding duration or flow may also vary noticeably from one cycle to the next.

Occasional variation is common and does not automatically mean something is wrong.

## Common causes

Several everyday and medical factors can shift cycle timing:

- Life stages such as puberty or perimenopause.
- Pregnancy or starting, stopping, or changing hormonal contraception.
- Significant weight loss or weight gain, intense exercise, or high ongoing stress.
- Underlying conditions such as polyendocrine metabolic ovarian syndrome (PMOS, previously called PCOS) or thyroid conditions.

## Why calendar forecasts fall short

Forecast models assume a reasonably stable underlying cycle length. When cycle lengths swing widely, a narrow expected-date range can create false reassurance or unnecessary worry. In Aeorbound, Irregular-Cycle Mode hides estimated windows for that reason.

## How to support your partner

- Follow your partner's lead on tracking. Logging dates and symptoms is useful for medical visits, but constant questioning can add stress.
- Keep expectations flexible around plans, energy, and comfort.
- Encourage a checkup with a clinician if irregularity persists, if periods stop, or if bleeding is unusually heavy or painful.`,
  },
  {
    id: 'pcos',
    title: 'PCOS and PMOS',
    summary:
      'Overview of polycystic ovary syndrome (also called polyendocrine metabolic ovarian syndrome), how it is assessed, and steady ways to offer support.',
    last_reviewed: '2026-12-25',
    reviewed_by_clinician: false,
    translation_status: 'reviewed',
    sources: [
      {
        label: 'Polyendocrine metabolic ovarian syndrome (PMOS)',
        url: 'https://www.nhs.uk/conditions/polyendocrine-metabolic-ovarian-syndrome-pmos/',
        publisher: 'NHS',
      },
      {
        label: 'About Polycystic Ovary Syndrome (PCOS)',
        url: 'https://www.nichd.nih.gov/health/topics/pcos/conditioninfo',
        publisher: 'NICHD',
      },
    ],
    what_this_is_not:
      'This is educational information for partners, not medical advice or a diagnostic checklist. Only a healthcare professional can evaluate symptoms and confirm PMOS or PCOS.',
    body: `## Terminology

Many clinics and medical sites refer to polycystic ovary syndrome (PCOS). Updated guidance from the NHS and NICHD also notes the name polyendocrine metabolic ovarian syndrome (PMOS), describing the same condition involving both hormonal and metabolic factors.

## How clinicians assess it

No single lab test confirms PCOS or PMOS on its own. According to NICHD, clinicians generally look for at least two of three features after ruling out other causes:

- Absent or irregular ovulation, often seen as infrequent, missed, or unpredictable periods.
- Elevated androgen levels measured in blood tests or physical signs such as acne or excess facial or body hair.
- Multiple small fluid-filled follicles visible on an ovary during ultrasound.

## Common experiences

Symptoms vary widely from person to person. Alongside irregular periods, people may experience fatigue, skin changes, hair thinning on the scalp, weight changes, or difficulty getting pregnant. NHS guidance also highlights long-term health monitoring, including blood sugar, blood pressure, and cholesterol checks, because metabolic factors are part of the condition.

## Management and daily support

While there is no cure, treatment focuses on the specific symptoms and long-term health goals of the individual. Clinicians may discuss lifestyle adjustments, hormonal options, medications for metabolic or skin symptoms, or fertility support when relevant.

- Listen before suggesting diets, supplements, or routines. Unsolicited advice about body weight or food often feels invalidating.
- Offer practical backup on hard days, such as groceries, cooking, or quiet company.
- Support regular follow-ups with a clinician who takes your partner's symptoms seriously.`,
  },
  {
    id: 'pmdd',
    title: 'PMDD and severe premenstrual changes',
    summary:
      'How premenstrual dysphoric disorder differs from common PMS, how doctors distinguish them, and how to be steady during difficult weeks.',
    last_reviewed: '2026-12-25',
    reviewed_by_clinician: false,
    translation_status: 'reviewed',
    sources: [
      {
        label: 'PMDD (premenstrual dysphoric disorder)',
        url: 'https://www.nhs.uk/conditions/pmdd-premenstrual-dysphoric-disorder/',
        publisher: 'NHS',
      },
      {
        label: 'PMS (premenstrual syndrome)',
        url: 'https://www.nhs.uk/conditions/pre-menstrual-syndrome/',
        publisher: 'NHS',
      },
    ],
    what_this_is_not:
      'This is educational information for partners, not a diagnosis. Aeorbound never infers PMDD or PMS from cycle or mood logs. Evaluation requires a clinician.',
    body: `## How PMDD differs from PMS

PMS is common and involves physical or emotional symptoms in the days before a period that usually ease once bleeding starts. According to the NHS, PMDD is a much more severe form of premenstrual disorder. It typically appears 1 to 2 weeks before a period and improves significantly a few days after bleeding begins, yet during the active window it can heavily disrupt work, study, sleep, and relationships.

## How clinicians diagnose it

There is no quick blood test for PMDD. NHS guidance notes that clinicians rely on tracking symptoms over at least two consecutive menstrual cycles using a daily symptom diary. Seeing a clear recurring pattern before bleeding, followed by relief afterward, helps separate PMDD from conditions such as ongoing depression or anxiety disorders.

## Treatment options a doctor may discuss

Depending on symptom severity and personal preferences, clinicians commonly discuss:

- Lifestyle supports such as regular movement, steady sleep habits, and reduced alcohol or caffeine.
- Talking therapies such as cognitive behavioural therapy (CBT).
- Medical treatments including SSRIs (which are sometimes taken only during part of the cycle) or hormonal options that reduce cycle shifts.

## Being a steady partner

- Take the symptom window seriously without treating your partner as fragile or incapable.
- Agree during calmer weeks on what helps most: fewer big decisions, quiet evenings, reassurance, or space.
- Avoid raising major relationship disputes during peak physical discomfort when both of you can wait a few days for a calmer talk.
- If thoughts of self-harm or severe distress ever occur, encourage prompt care from a doctor or local emergency services.`,
  },
  {
    id: 'anxiety',
    title: 'Understanding anxiety',
    summary:
      'What anxiety disorders look like, why reassurance alone has limits, and evidence-based ways to respond calmly.',
    last_reviewed: '2026-12-25',
    reviewed_by_clinician: false,
    translation_status: 'reviewed',
    sources: [
      {
        label: 'Anxiety disorders fact sheet',
        url: 'https://www.who.int/news-room/fact-sheets/detail/anxiety-disorders',
        publisher: 'WHO',
      },
      {
        label: 'Caring for your mental health',
        url: 'https://www.nimh.nih.gov/health/topics/caring-for-your-mental-health',
        publisher: 'NIMH',
      },
    ],
    what_this_is_not:
      'This is educational information for partners, not therapy, diagnosis, or crisis care. Anxiety symptoms vary across people and should be assessed by a qualified professional when persistent.',
    body: `## What anxiety disorders involve

Everyone feels worried or tense at times. The World Health Organization notes that anxiety disorders involve excessive fear, worry, or related behavioural changes that persist and interfere with daily life. Globally, WHO estimated around 470 million people were affected in 2023 (about 5.8% of the population), and roughly 1 in 4 receive treatment.

Physical symptoms often accompany worry: a racing heart, muscle tension, restlessness, digestive discomfort, shortness of breath, or trouble sleeping.

## Evidence-based treatments

Effective treatments exist and are widely studied:

- Psychological therapies, especially cognitive behavioural therapy (CBT) and gradual exposure approaches.
- Medications such as SSRIs when recommended by a clinician. WHO notes that benzodiazepines are generally not recommended for long-term management of anxiety disorders because of dependence and side-effect risks.
- Daily habits including steady sleep, reduced caffeine, physical activity, and structured breathing or grounding practices.

## Practical support as a partner

- Slow the pace. A calm, short sentence helps more than a long list of logical proofs that nothing bad will happen.
- Ask what is useful right now: sitting together quietly, stepping outside, or breaking one task into smaller pieces.
- Avoid feeding endless reassurance loops. Kind acknowledgement paired with gentle boundaries supports both people better over time.
- Remember that you do not have to solve the underlying disorder yourself. Professional support works alongside partner care.`,
  },
  {
    id: 'borderline-personality-disorder',
    title: 'Borderline personality disorder',
    summary:
      'Stigma-free overview of BPD, what evidence-based treatment looks like, and grounded ways to support a loved one while protecting your own wellbeing.',
    last_reviewed: '2026-12-25',
    reviewed_by_clinician: false,
    translation_status: 'reviewed',
    sources: [
      {
        label: 'Borderline Personality Disorder',
        url: 'https://www.nimh.nih.gov/health/publications/borderline-personality-disorder',
        publisher: 'NIMH',
      },
    ],
    what_this_is_not:
      'This is educational information, not a diagnosis or treatment guide. Never label a partner with BPD based on arguments or mood logs. Only a licensed mental health professional can evaluate and diagnose it.',
    body: `## A plain, stigma-free overview

Borderline personality disorder (BPD) is a mental health condition characterized by ongoing patterns of shifting moods, self-image, and behaviour. According to the National Institute of Mental Health (NIMH), these patterns often show up as intense emotions, rapid mood changes, difficulty feeling secure in relationships, fear of abandonment, or impulsive decisions during high distress.

Many public stereotypes around BPD are unfair and inaccurate. With proper care and support, people living with BPD can build stable routines, strong relationships, and lasting emotion-regulation skills.

## Assessment and co-occurring conditions

BPD is diagnosed by a licensed mental health professional after a thorough evaluation of history, symptoms, and rule-outs. It frequently occurs alongside other conditions such as depression, anxiety disorders, PTSD, eating disorders, or substance-use challenges, so careful clinical assessment matters.

## Evidence-based treatment

NIMH identifies structured psychotherapy as the primary treatment for BPD:

- **Dialectical behaviour therapy (DBT):** teaches practical skills for mindfulness, distress tolerance, emotion regulation, and interpersonal communication.
- **Cognitive behavioural therapy (CBT):** helps examine core beliefs and shift unhelpful patterns of reaction.
- **Family or partner therapy:** can help loved ones communicate clearly and respond constructively during high tension.

No single medication cures BPD, though clinicians sometimes prescribe medication to address specific co-occurring symptoms such as severe mood swings or depression.

## Supporting a partner and caring for yourself

- Validate the emotion without agreeing with distorted conclusions or harmful behaviour.
- Speak calmly and keep commitments predictable. Clear expectations reduce uncertainty.
- Hold respectful boundaries consistently rather than reacting defensively in the middle of distress.
- Consider your own support too, including individual counselling if needed. Both people deserve care and steadiness.
- If someone is in immediate danger or expressing thoughts of self-harm, contact local emergency services or a qualified professional right away.`,
  },
  {
    id: 'stress-and-withdrawal',
    title: 'Stress and withdrawal',
    summary:
      'How prolonged stress affects attention, irritability, and the urge to pull away, plus simple routines that lower friction.',
    last_reviewed: '2026-12-25',
    reviewed_by_clinician: false,
    translation_status: 'reviewed',
    sources: [
      {
        label: 'Stress questions and answers',
        url: 'https://www.who.int/news-room/questions-and-answers/item/stress',
        publisher: 'WHO',
      },
      {
        label: 'Caring for your mental health',
        url: 'https://www.nimh.nih.gov/health/topics/caring-for-your-mental-health',
        publisher: 'NIMH',
      },
    ],
    what_this_is_not:
      'This is educational information for partners, not clinical care. Long-lasting distress or exhaustion deserves assessment from a healthcare provider.',
    body: `## How stress shows up

The World Health Organization describes stress as a natural human response to pressure or uncertainty. When demands exceed rest and resources, stress can show up physically (headaches, tight shoulders, upset stomach, poor sleep) and mentally (difficulty concentrating, irritability, feeling overwhelmed, or shutting down).

## Why someone may withdraw

Different people react to overload differently. Some want to talk everything through right away; others pull back to reduce stimulation and avoid snapping at people they care about. Pulling away is not always a lack of love or interest.

## Simple stabilizing habits

WHO notes practical daily steps that help bring stress levels down:

- Keeping a simple, predictable daily routine where possible.
- Protecting sleep consistency and basic meals.
- Taking brief movement or screen-free breaks.
- Staying connected with trusted friends, family, or community.

## What helps between partners

- Clarify what a pause means. Saying "I need thirty minutes to decompress and will come back at eight" feels very different from disappearing in silence.
- Separate logistical overload from relationship problems. Taking one chore off the table often does more than a long pep talk.
- Revisit tough conversations after both people have rested and eaten.`,
  },
  {
    id: 'conflict-repair',
    title: 'Conflict and repair',
    summary:
      'What separates constructive disagreement from draining cycles, and how structured pauses and follow-through repair trust.',
    last_reviewed: '2026-12-25',
    reviewed_by_clinician: false,
    translation_status: 'reviewed',
    sources: [
      {
        label: 'Happy couples: How to keep your relationship healthy',
        url: 'https://www.apa.org/topics/marriage-relationships/healthy-relationships',
        publisher: 'APA',
      },
    ],
    what_this_is_not:
      'This is educational information about communication, not couples therapy or safety advice. If you ever feel unsafe or threatened in a relationship, prioritize safety and contact local emergency services or someone you trust.',
    body: `## Disagreement is normal

Research summarized by the American Psychological Association (APA) emphasizes that healthy couples still disagree. What predicts long-term stability is not the absence of conflict, but how partners handle disagreement and return to each other afterward.

## Patterns that wear down trust

APA highlights destructive conflict styles that make repair harder:

- Raising voices, insults, or sweeping criticism aimed at character rather than a specific situation.
- Contempt or sarcasm that signals disrespect.
- Shutting down or withdrawing indefinitely without coming back to finish the talk.

## Practical repair steps

1. **Pause before escalation.** Agree in advance to call a short timeout if voices rise or hearts race, and name a specific time to resume.
2. **Stick to one issue.** Bring up the concrete moment that hurt rather than dumping a list of old grievances.
3. **Describe impact, not motive.** Speak about what you felt and heard instead of declaring what the other person intended.
4. **Offer a specific repair.** A real apology names the action, acknowledges its effect, and states what will change next time.
5. **Follow through.** Repair is completed by behavior over the days that follow, not just words in the moment.

## When to seek outside support

If the same argument keeps repeating without resolution, APA notes that meeting with a licensed relationship therapist early can give both partners structured tools before resentment deepens.`,
  },
  {
    id: 'listening-without-fixing',
    title: 'Listening without fixing',
    summary:
      'Practical habits for hearing your partner out before jumping to advice, problem-solving, or debate.',
    last_reviewed: '2026-12-25',
    reviewed_by_clinician: false,
    translation_status: 'reviewed',
    sources: [
      {
        label: 'Happy couples: How to keep your relationship healthy',
        url: 'https://www.apa.org/topics/marriage-relationships/healthy-relationships',
        publisher: 'APA',
      },
      {
        label: 'Borderline Personality Disorder',
        url: 'https://www.nimh.nih.gov/health/publications/borderline-personality-disorder',
        publisher: 'NIMH',
      },
    ],
    what_this_is_not:
      'This is educational communication guidance, not psychotherapy. Persistent conflict or emotional distress may benefit from a qualified counsellor.',
    body: `## Why quick fixes backfire

When someone you love is upset, jumping straight to solutions usually comes from care. Yet premature advice can make the other person feel rushed, misunderstood, or dismissed, as though their reaction is inconvenient to sit with.

## A simple four-step habit

1. **Ask which mode they want.** A short question such as "Do you want me to just listen right now, or think through options together?" removes guesswork.
2. **Give full attention.** Put the phone face down, pause other tasks, and listen to understand the feeling behind the facts, a habit highlighted in APA relationship guidance.
3. **Reflect back briefly.** Summarize what you heard in plain words ("That sounded exhausting, especially after already asking once") and check if you got it right.
4. **Validate before advising.** NIMH guidance on supporting loved ones emphasizes validating emotions calmly even when you see details differently.

## Keeping it regular

APA recommends regular check-ins that go beyond chores, schedules, and bills. Small, unhurried conversations during ordinary weeks make hard conversations easier to handle when they arrive.`,
  },
  {
    id: 'supporting-low-mood',
    title: 'Supporting someone with low mood',
    summary:
      'What depressive disorder involves, evidence-based treatments, and realistic ways to stay present without burning out.',
    last_reviewed: '2026-12-25',
    reviewed_by_clinician: false,
    translation_status: 'reviewed',
    sources: [
      {
        label: 'Depressive disorder (depression) fact sheet',
        url: 'https://www.who.int/news-room/fact-sheets/detail/depression',
        publisher: 'WHO',
      },
      {
        label: 'Caring for your mental health',
        url: 'https://www.nimh.nih.gov/health/topics/caring-for-your-mental-health',
        publisher: 'NIMH',
      },
    ],
    what_this_is_not:
      'This is educational information for partners, not medical diagnosis or crisis care. Persistent low mood lasting two weeks or more should be discussed with a qualified clinician.',
    body: `## Low mood versus depression

Temporary sadness and flat days are part of ordinary life. According to the World Health Organization (WHO), depressive disorder involves persistent low mood or loss of pleasure and interest in activities lasting at least 2 weeks, often affecting sleep, appetite, concentration, energy, and feelings of self-worth. WHO estimated that roughly 5.2% of adults globally experienced depression in 2023.

## Evidence-based treatment

Depression is treatable. WHO highlights psychological treatments as first-line care, including:

- Behavioural activation (rebuilding small, doable daily actions).
- Cognitive behavioural therapy (CBT).
- Interpersonal psychotherapy (IPT) and problem-solving therapy.
- Medication when prescribed and monitored by a doctor, particularly for moderate to severe depression.

## Practical ways to help

- Keep invitations small and low pressure. Sitting together for tea or taking a ten-minute walk beats asking someone to attend a big event.
- Help with concrete friction: a simple meal, laundry, or helping look up clinic hours if asked.
- Avoid cheerful slogans like "just think positive." Plain steadiness ("I am here with you tonight") tends to land far better.
- Protect your own rest and outside friendships. Supporting someone over weeks requires pacing yourself too.

## When to escalate care

If low mood persists beyond 2 weeks, worsens, or includes thoughts of hopelessness or self-harm, encourage prompt evaluation by a doctor or mental health professional, and seek local emergency care if there is immediate risk.`,
  },
  {
    id: 'sleep-energy-social-battery',
    title: 'Sleep, energy, and social battery',
    summary:
      'How short-term and long-term sleep loss drains daily capacity, practical sleep habits, and respecting different recovery needs.',
    last_reviewed: '2026-12-25',
    reviewed_by_clinician: false,
    translation_status: 'reviewed',
    sources: [
      {
        label: 'Insomnia',
        url: 'https://www.nhs.uk/conditions/insomnia/',
        publisher: 'NHS',
      },
      {
        label: 'Caring for your mental health',
        url: 'https://www.nimh.nih.gov/health/topics/caring-for-your-mental-health',
        publisher: 'NIMH',
      },
    ],
    what_this_is_not:
      'This is educational information, not a clinical sleep evaluation. Ongoing insomnia or severe daytime sleepiness should be discussed with a doctor.',
    body: `## Sleep needs and insomnia

The NHS notes that most adults average around 7 to 9 hours of sleep per night, though individual needs vary. Insomnia involves regularly having trouble falling asleep, staying asleep, or waking up tired. It is described as short-term when lasting less than 3 months and long-term when continuing for 3 months or more.

## Everyday habits that help

Simple routines often make a measurable difference over a few weeks:

- Keep wake-up and bedtime hours consistent, even after a rough night.
- Avoid caffeine within about 6 hours of bedtime, and reduce heavy meals or bright screens close to sleep.
- Keep the bedroom quiet, dark, and cool.
- If sleep does not come after lying awake, get up briefly for a quiet low-light activity before trying again.

When insomnia persists, the NHS recommends checking with a doctor, who may discuss cognitive behavioural therapy for insomnia (CBT-I) rather than relying on sleeping tablets long-term.

## Energy and social battery as a couple

Short sleep lowers patience, memory, and emotional resilience for almost everyone. Checking energy and social battery separately from mood makes it easier to spot when silence or irritability simply means fatigue.

- Plan demanding errands and serious talks on rested days whenever possible.
- Respect differing needs for quiet recovery after work or social gatherings.
- Keep evenings low friction with simple wind-down cues both of you enjoy.`,
  },
  {
    id: 'when-to-seek-help',
    title: 'When to seek professional help',
    summary:
      'Clear signs that everyday support is no longer enough, how to bring up the idea respectfully, and what a first appointment usually covers.',
    last_reviewed: '2026-12-25',
    reviewed_by_clinician: false,
    translation_status: 'reviewed',
    sources: [
      {
        label: 'Caring for your mental health',
        url: 'https://www.nimh.nih.gov/health/topics/caring-for-your-mental-health',
        publisher: 'NIMH',
      },
      {
        label: 'Depressive disorder (depression) fact sheet',
        url: 'https://www.who.int/news-room/fact-sheets/detail/depression',
        publisher: 'WHO',
      },
      {
        label: 'Happy couples: How to keep your relationship healthy',
        url: 'https://www.apa.org/topics/marriage-relationships/healthy-relationships',
        publisher: 'APA',
      },
    ],
    what_this_is_not:
      'This is general educational guidance, not emergency instructions or a triage tool. If someone is at immediate risk of harm, contact local emergency services or go to the nearest hospital emergency department.',
    body: `## Signs to speak with a professional

Partners play an important supportive role, but they are not trained clinicians. NIMH recommends seeking professional help when distressing symptoms last for 2 weeks or more or noticeably disrupt daily life, including:

- Persistent trouble sleeping or sudden shifts in appetite.
- Ongoing sadness, numbness, irritability, or intense worry.
- Difficulty concentrating or keeping up with basic work, study, or self-care routines.
- Recurring physical symptoms without a clear explanation, or severe menstrual disruption.
- Relationship conflicts that repeat in the same destructive loop without resolution.

## Starting the conversation

- Bring it up during a calm moment, never mid-argument.
- Focus on specific observations and care ("I have noticed how exhausted and tense these last few weeks have been for you. Would it help to talk to a doctor together?").
- Offer practical help without taking over: checking clinic locations, preparing a short list of symptoms or dates, or offering to wait nearby during the visit.

## What a first step looks like

Starting with a primary care doctor or general practitioner is often the simplest path. They can check physical contributors (such as thyroid, iron, sleep, or hormonal factors), talk through therapy options, or refer to a specialist. Bring a simple record of how long symptoms have lasted and how they affect daily routines.`,
  },
];
