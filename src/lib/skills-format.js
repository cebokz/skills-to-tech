/**
 * Plain-language labels for the Baseline engine's internal terms (spec 12:
 * don't overwhelm people with technical terminology or AI classifications).
 *
 * Many users don't speak English as a first language: keep every label SHORT,
 * use common words, and avoid idioms ("carries over", "you said so").
 * Evidence strength is deliberately never shown.
 */
export const CATEGORIES = ['Technical', 'Digital', 'Cognitive', 'Interpersonal', 'Organizational', 'Practical', 'Leadership'];

export const categoryLabel = (c) =>
  ({
    Technical: 'Technical skills',
    Digital: 'Computer skills',
    Cognitive: 'Thinking skills',
    Interpersonal: 'People skills',
    Organizational: 'Planning skills',
    Practical: 'Hands-on skills',
    Leadership: 'Leading skills',
  })[c] || 'Other skills';

/** One icon per group, so the page can be scanned without reading. */
export const categoryIcon = (c) =>
  ({
    Technical: 'code-slash-outline',
    Digital: 'laptop-outline',
    Cognitive: 'bulb-outline',
    Interpersonal: 'people-outline',
    Organizational: 'calendar-outline',
    Practical: 'construct-outline',
    Leadership: 'flag-outline',
  })[c] || 'ellipse-outline';

export const categoryShort = (c) => categoryLabel(c).replace(' skills', '');

export const originLabel = (s) =>
  s.attributionStatus === 'User reported'
    ? 'Added by you'
    : s.attributionStatus === 'Directly reported'
      ? 'Written in your CV'
      : s.attributionStatus === 'Reasonably derived'
        ? 'From your work'
        : s.confirmed
          ? 'You said yes'
          : 'Please check';

export const evidenceLabel = (type) =>
  ({
    Declared: 'You wrote',
    Activity: 'From your work',
    Achievement: 'From something you achieved',
    Qualification: 'From a course or qualification',
    Certificate: 'From your certificate',
    'User reported': 'You added this',
  })[type] || 'From your CV';

export const levelLabel = (p) => (p === 'Not established' || !p ? 'Not tested yet' : p);

export const transferLabel = (t) => ({ High: 'Useful in many jobs', Moderate: 'Useful in some jobs', Limited: 'Mostly for this kind of work' })[t] || '';
