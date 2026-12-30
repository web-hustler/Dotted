export interface StudioBook {
  id: string;
  title: string;
  author: string;
  category: string;
  coverColor: string;
  spineColor: string;
  accentColor: string;
  darkText?: boolean;
  width: number;
  height: number;
  depth: number;
  shelfPos: [number, number, number];
  shelfRot?: [number, number, number];
  pages: Array<{ heading: string; body: string }>;
}

// Note: Pages contain original concise reading notes & summaries (not verbatim copyrighted text).
export const STUDIO_BOOKS: StudioBook[] = [
  // ---- LOWER SHELF (y base = 1.385) ----
  {
    id: 'book-atomic-habits',
    title: 'Atomic Habits',
    author: 'James Clear',
    category: 'SUMMARY · HABITS',
    coverColor: '#F3EFE6',
    spineColor: '#DED8CB',
    accentColor: '#C89B3C',
    darkText: true,
    width: 0.16,
    height: 0.56,
    depth: 0.36,
    shelfPos: [-2.62, 1.665, -0.22],
    shelfRot: [0, 0, 0],
    pages: [
      {
        heading: 'Note 1 · 1% Better Every Day',
        body: 'Small improvements rarely feel dramatic in the moment, yet tiny daily habits compound over months into remarkable results.\n\nFocus less on setting bigger goals and more on building better systems that make progress automatic.',
      },
      {
        heading: 'Note 2 · Identity-Based Habits',
        body: 'Lasting change starts with who you want to become, not just what you want to achieve. Every small action is a vote for that identity.',
      },
      {
        heading: 'Note 3 · The Four Laws',
        body: 'Make good habits Obvious, Attractive, Easy, and Satisfying. Shape your environment so the right next step has the least friction.',
      },
      {
        heading: 'Note 4 · Never Miss Twice',
        body: 'Missing a day happens to everyone. Return quickly so a slip never becomes a new habit. Consistency beats perfection.',
      },
    ],
  },
  {
    id: 'book-deep-work',
    title: 'Deep Work',
    author: 'Cal Newport',
    category: 'SUMMARY · FOCUS',
    coverColor: '#1E2D3D',
    spineColor: '#141F2B',
    accentColor: '#E5C07B',
    width: 0.15,
    height: 0.55,
    depth: 0.35,
    shelfPos: [-2.43, 1.66, -0.22],
    shelfRot: [0, 0, 0],
    pages: [
      {
        heading: 'Note 1 · Depth Over Busyness',
        body: 'Shallow work feels productive yet rarely moves the needle. Deep work is uninterrupted concentration on demanding tasks that create real value.',
      },
      {
        heading: 'Note 2 · Schedule Your Focus',
        body: 'Treat deep work blocks like important client meetings. Protect ninety-minute windows before reactive requests fill your day.',
      },
      {
        heading: 'Note 3 · Embrace Boredom',
        body: 'Reaching for your phone in every quiet moment trains the brain to reject focus. Let small pauses stay quiet.',
      },
      {
        heading: 'Note 4 · Clean Shutdown',
        body: 'End the workday with a calm shutdown ritual so rest restores the attention required for tomorrow.',
      },
    ],
  },
  {
    id: 'book-alchemist',
    title: 'The Alchemist',
    author: 'Paulo Coelho',
    category: 'SUMMARY · FICTION',
    coverColor: '#D47B2B',
    spineColor: '#AD5F1D',
    accentColor: '#FFF3DC',
    width: 0.15,
    height: 0.54,
    depth: 0.35,
    // Gently leaning / slanting against Deep Work
    shelfPos: [-2.18, 1.64, -0.22],
    shelfRot: [0, 0, -0.24],
    pages: [
      {
        heading: 'Note 1 · Personal Legend',
        body: 'Santiago leaves comfort behind to chase a recurring dream of treasure. Your Personal Legend is the calling you pursue before fear talks you out of it.',
      },
      {
        heading: 'Note 2 · Omens & Curiosity',
        body: 'Pay attention to small signs, teachers, and lessons hidden inside ordinary days. The hardest step is trusting your path enough to begin.',
      },
      {
        heading: 'Note 3 · Fear of Failure',
        body: 'The fear of suffering is often worse than suffering itself. Growth only arrives when you keep moving forward with sincere intent.',
      },
      {
        heading: 'Note 4 · Coming Full Circle',
        body: 'The treasure waited where the journey began, yet Santiago only became ready to recognize it by crossing the desert first.',
      },
    ],
  },
  {
    id: 'book-ikigai',
    title: 'Ikigai',
    author: 'Héctor García & Francesc Miralles',
    category: 'SUMMARY · PURPOSE',
    coverColor: '#2E5954',
    spineColor: '#20423E',
    accentColor: '#F3DFC8',
    width: 0.14,
    height: 0.52,
    depth: 0.34,
    // Lying horizontally (bottom of stack)
    shelfPos: [-1.18, 1.455, -0.2],
    shelfRot: [0, 0.06, Math.PI / 2],
    pages: [
      {
        heading: 'Note 1 · A Reason to Wake Up',
        body: 'Ikigai lives where four circles meet: what you love, what you are good at, what the world needs, and what sustains you.',
      },
      {
        heading: 'Note 2 · Flow & Craft',
        body: 'We lose track of time when a meaningful challenge meets our growing skill. Stay devoted to one craft attentively.',
      },
      {
        heading: 'Note 3 · Gentle Longevity',
        body: 'Unhurried pace, daily movement, curiosity, and warm friendships carry purpose steadily across decades.',
      },
      {
        heading: 'Note 4 · Keep It Simple',
        body: 'Small morning rituals and gratitude for ordinary days keep direction steady.',
      },
    ],
  },
  {
    id: 'book-power-of-now',
    title: 'The Power of Now',
    author: 'Eckhart Tolle',
    category: 'SUMMARY · MINDFULNESS',
    coverColor: '#EAE6DC',
    spineColor: '#D5CFC3',
    accentColor: '#3B6E4C',
    darkText: true,
    width: 0.14,
    height: 0.48,
    depth: 0.32,
    // Lying horizontally (stacked cleanly on top of Ikigai)
    shelfPos: [-1.16, 1.595, -0.2],
    shelfRot: [0, -0.05, Math.PI / 2],
    pages: [
      {
        heading: 'Note 1 · You Are Not Your Thoughts',
        body: 'Most stress comes from replaying yesterday or rehearsing tomorrow. Observe thoughts without treating every one as fact.',
      },
      {
        heading: 'Note 2 · Return to the Present',
        body: 'Anchor back into your breath, the weight of your hands, or the light in the room whenever the mind speeds up.',
      },
      {
        heading: 'Note 3 · Acceptance Before Action',
        body: 'Accept what is already true calmly first, then take clear decisive action.',
      },
      {
        heading: 'Note 4 · Stillness in Motion',
        body: 'Walking, sketching, or listening attentively can all become quiet anchors to the present moment.',
      },
    ],
  },
  {
    id: 'book-meditations',
    title: 'Meditations',
    author: 'Marcus Aurelius',
    category: 'SUMMARY · PHILOSOPHY',
    coverColor: '#2B2624',
    spineColor: '#1E1A18',
    accentColor: '#C8A97E',
    width: 0.16,
    height: 0.56,
    depth: 0.36,
    // Vertical anchor
    shelfPos: [0.1, 1.665, -0.22],
    shelfRot: [0, 0, 0],
    pages: [
      {
        heading: 'Note 1 · Control What Is Yours',
        body: 'You have power over your mind, choices, and character, not external events. Invest energy in how you respond.',
      },
      {
        heading: 'Note 2 · The Obstacle Is Part of the Work',
        body: 'Unexpected setbacks are not interruptions; they are the training ground for patience and clarity.',
      },
      {
        heading: 'Note 3 · Kindness & Perspective',
        body: 'Meeting frustration with patience protects your own peace while helping others grow.',
      },
      {
        heading: 'Note 4 · Brief Life, Present Duty',
        body: 'Spend less effort chasing applause and more effort doing the honest work right in front of you.',
      },
    ],
  },
  {
    id: 'book-mans-search',
    title: "Man's Search for Meaning",
    author: 'Viktor E. Frankl',
    category: 'SUMMARY · MEANING',
    coverColor: '#6D3330',
    spineColor: '#4E2321',
    accentColor: '#F0DCC4',
    width: 0.14,
    height: 0.51,
    depth: 0.33,
    // Slight lean to the right
    shelfPos: [0.34, 1.63, -0.22],
    shelfRot: [0, 0, 0.2],
    pages: [
      {
        heading: 'Note 1 · The Last Freedom',
        body: 'Between stimulus and response lies a small space. Choosing your attitude in difficult moments preserves inner freedom.',
      },
      {
        heading: 'Note 2 · Sources of Meaning',
        body: 'Meaning emerges through creating meaningful work, deeply loving someone, or showing courage in hardship.',
      },
      {
        heading: 'Note 3 · Ask What Life Asks of You',
        body: 'Rather than only asking what you want from life, respond honestly to the responsibilities placed before you today.',
      },
      {
        heading: 'Note 4 · Quiet Resilience',
        body: 'When you have a clear "why," almost any difficult "how" becomes bearable.',
      },
    ],
  },
  {
    id: 'book-four-agreements',
    title: 'The Four Agreements',
    author: 'Don Miguel Ruiz',
    category: 'SUMMARY · WISDOM',
    coverColor: '#4B5B6E',
    spineColor: '#354150',
    accentColor: '#E8DFD2',
    width: 0.14,
    height: 0.52,
    depth: 0.34,
    // Displayed straight near right side
    shelfPos: [1.62, 1.645, -0.22],
    shelfRot: [0, 0, 0],
    pages: [
      {
        heading: 'Note 1 · Be Impeccable With Your Word',
        body: 'Speak with honesty and kindness. Avoid using words to tear down yourself or others.',
      },
      {
        heading: 'Note 2 · Do Not Take Things Personally',
        body: 'What others say and do reflects their own story and mood, rarely your true worth.',
      },
      {
        heading: 'Note 3 · Do Not Make Assumptions',
        body: 'Ask clear questions instead of inventing anxious stories in the silence. Communication prevents unnecessary conflict.',
      },
      {
        heading: 'Note 4 · Always Do Your Best',
        body: 'Your best changes depending on your energy and rest. Give sincere effort without harsh self-judgment.',
      },
    ],
  },
  {
    id: 'book-essentialism',
    title: 'Essentialism',
    author: 'Greg McKeown',
    category: 'SUMMARY · CLARITY',
    coverColor: '#D8CFC2',
    spineColor: '#BEB4A6',
    accentColor: '#B84A39',
    darkText: true,
    width: 0.15,
    height: 0.54,
    depth: 0.35,
    // Straight companion
    shelfPos: [1.8, 1.655, -0.22],
    shelfRot: [0, 0, 0],
    pages: [
      {
        heading: 'Note 1 · Less, But Better',
        body: 'Saying yes to everything spreads energy too thin. Focus relentlessly on the vital few tasks that actually matter.',
      },
      {
        heading: 'Note 2 · The Power of a Graceful No',
        body: 'A polite, clear "no" today protects your energy to deliver extraordinary work on what you promised.',
      },
      {
        heading: 'Note 3 · Build Margin',
        body: 'Leave breathing room in your schedule so surprises never turn calm work into frantic emergencies.',
      },
      {
        heading: 'Note 4 · Subtract to Improve',
        body: 'Progress often comes from removing friction and noise rather than piling on another task.',
      },
    ],
  },

  // ---- UPPER SHELF (y base = 2.135) ----
  {
    id: 'book-stillness',
    title: 'Stillness Is the Key',
    author: 'Ryan Holiday',
    category: 'SUMMARY · STOICISM',
    coverColor: '#3B4A3F',
    spineColor: '#2A362D',
    accentColor: '#EFE3CF',
    width: 0.15,
    height: 0.53,
    depth: 0.34,
    shelfPos: [-2.12, 2.4, -0.22],
    shelfRot: [0, 0, -0.18],
    pages: [
      {
        heading: 'Note 1 · Quiet the Mind',
        body: 'Clarity rarely appears in hurry. Slow down enough to separate what is urgent from what is genuinely important.',
      },
      {
        heading: 'Note 2 · Guard Your Spirit',
        body: 'Gratitude, humility, and modest ambition keep success grounded instead of restless.',
      },
      {
        heading: 'Note 3 · Rest the Body',
        body: 'Walk without headphones, sleep enough, and create simple routines that calm the nervous system.',
      },
      {
        heading: 'Note 4 · Enough Is Wealth',
        body: 'Knowing when a design, project, or day is truly enough brings lasting peace.',
      },
    ],
  },
  {
    id: 'book-show-your-work',
    title: 'Show Your Work!',
    author: 'Austin Kleon',
    category: 'SUMMARY · CREATIVITY',
    coverColor: '#C49A45',
    spineColor: '#9E7B33',
    accentColor: '#1C1B19',
    darkText: true,
    width: 0.14,
    height: 0.48,
    depth: 0.32,
    // Horizontal flat accent book on upper shelf
    shelfPos: [0.3, 2.205, -0.2],
    shelfRot: [0, -0.08, Math.PI / 2],
    pages: [
      {
        heading: 'Note 1 · Be an Amateur',
        body: 'Share openly while you learn. Curiosity and honesty invite far better conversations than pretending to know everything.',
      },
      {
        heading: 'Note 2 · Share the Process',
        body: 'People connect deeply with sketches, messy drafts, and lessons learned, not just polished final reveals.',
      },
      {
        heading: 'Note 3 · Teach What You Know',
        body: 'Turning a small trick or insight into a clear note multiplies its value for both you and others.',
      },
      {
        heading: 'Note 4 · Keep Showing Up',
        body: 'Small consistent shares beat rare perfectionistic bursts.',
      },
    ],
  },
  {
    id: 'book-creative-act',
    title: 'The Creative Act',
    author: 'Rick Rubin',
    category: 'SUMMARY · CRAFT',
    coverColor: '#F5F2EB',
    spineColor: '#DFDBD2',
    accentColor: '#18181B',
    darkText: true,
    width: 0.16,
    height: 0.54,
    depth: 0.35,
    // Crisp upright display on right side of upper shelf
    shelfPos: [2.05, 2.405, -0.22],
    shelfRot: [0, 0, 0.12],
    pages: [
      {
        heading: 'Note 1 · Attention Is the Instrument',
        body: 'Creativity is a way of paying close attention. Notice tiny textures, shadows, rhythms, and feelings others rush past.',
      },
      {
        heading: 'Note 2 · Make for Yourself First',
        body: 'Chase what genuinely excites your own taste instead of guessing what algorithms or crowds expect.',
      },
      {
        heading: 'Note 3 · Experiment Gently',
        body: 'Treat ideas like living sketches. Test variations playfully without getting overly attached to the first version.',
      },
      {
        heading: 'Note 4 · Know When to Let Go',
        body: 'At some point refining stops improving the work. Ship it, learn from it, and begin the next chapter.',
      },
    ],
  },
];
