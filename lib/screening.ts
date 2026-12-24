import type { Lang } from './languages';
import type { RawPoint } from '@/types/guide';

/**
 * Cancer self-screening ("કેન્સર નું સ્ક્રીનીંગ") from the foundation's brochure, page 2.
 * Gujarati is verbatim from the brochure; Hindi and English are drafts awaiting clinician review.
 * Scoring follows the brochure: Q1–3 "yes" = 1 point, Q4–13 "yes" = 4 points, "no" = 0.
 *
 * The questions below are the BUILT-IN set. The live set is read from the `screening_questions` and
 * `screening_bands` tabs of the Google Sheet (lib/screeningConfig.ts) and these are used only when
 * the tabs are missing or empty.
 */

export type Band = 'none' | 'screen' | 'doctor';

export interface ScreeningQuestion {
  id: number;
  /** Points added for a "yes". A whole number above 0; the brochure uses 1 and 4. */
  weight: number;
  text: Record<Lang, string>;
  /** Pictures for this question, per language (from the Sheet). Replace the guide point's pictures when present. */
  images?: Partial<Record<Lang, string[]>>;
  /** YouTube video id per language (from the Sheet). */
  videos?: Partial<Record<Lang, string>>;
  /** Guide point whose text and pictures "Learn more" shows under this question. */
  pointId?: string;
  /** Show only that point's pictures (its text is just a list of video names). */
  imagesOnly?: boolean;
}

const BASE_QUESTIONS: ScreeningQuestion[] = [
  {
    id: 1,
    weight: 1,
    text: {
      gu: 'ફેમિલીમાં કોઈને કેન્સર થયેલું છે? (લોહીના સંબંધમાં બાપ, ભાઈ-બહેન, દાદા-દાદી)',
      hi: 'क्या परिवार में किसी को कैंसर हुआ है? (खून के रिश्ते में पिता, भाई-बहन, दादा-दादी)',
      en: 'Has anyone in your family had cancer? (blood relatives: father, siblings, grandparents)',
    },
  },
  {
    id: 2,
    weight: 1,
    text: {
      gu: 'તમને કોઈ વ્યસન છે? (તમાકુ ચાવવું / તમાકુ સ્મોકિંગ-બીડી સિગરેટ / પાન-મસાલા / ગુટખા / સોપારી / દારૂ)',
      hi: 'क्या आपको कोई लत है? (तंबाकू चबाना / बीड़ी-सिगरेट पीना / पान-मसाला / गुटखा / सुपारी / शराब)',
      en: 'Do you have any addiction? (chewing tobacco / smoking bidi or cigarettes / paan masala / gutkha / areca nut / alcohol)',
    },
  },
  {
    id: 3,
    weight: 1,
    text: {
      gu: 'તમારામાં નીચેનામાંથી કાંઈ છે? (ખૂબ જાડા હોવું / બેઠાડુ જીવન / ફાસ્ટ ફૂડ ખાવું / ઘણા સાથે જાતીય સંબંધ / અસુરક્ષિત સેક્સ / ઓરલ સેક્સ)',
      hi: 'क्या आपमें इनमें से कुछ है? (बहुत ज़्यादा मोटापा / बैठे-बैठे रहने वाला जीवन / फ़ास्ट फ़ूड खाना / कई लोगों से यौन संबंध / असुरक्षित सेक्स / ओरल सेक्स)',
      en: 'Does any of these apply to you? (severe obesity / sedentary lifestyle / eating fast food / multiple sexual partners / unprotected sex / oral sex)',
    },
  },
  {
    id: 4,
    weight: 4,
    text: {
      gu: 'શું છેલ્લા 1-2 મહિનામાં 5 થી 7 કિલો વજન ઉતર્યું છે?',
      hi: 'क्या पिछले 1-2 महीनों में 5 से 7 किलो वज़न कम हुआ है?',
      en: 'Have you lost 5 to 7 kg of weight in the last 1–2 months?',
    },
  },
  {
    id: 5,
    weight: 4,
    text: {
      gu: 'સ્વરપેટીનું કેન્સર: તમારા અવાજમાં ફેરફાર છે?',
      hi: 'स्वरयंत्र (गले) का कैंसर: क्या आपकी आवाज़ में बदलाव आया है?',
      en: 'Voice box (larynx) cancer: Has your voice changed?',
    },
  },
  {
    id: 6,
    weight: 4,
    text: {
      gu: 'અન્નનળીનું કેન્સર: ખોરાક ગળવામાં તકલીફ અથવા ઉલ્ટીમાં લોહી પડે છે?',
      hi: 'भोजन नली का कैंसर: क्या खाना निगलने में तकलीफ़ होती है या उल्टी में खून आता है?',
      en: 'Food pipe (oesophagus) cancer: Do you have difficulty swallowing food, or blood in your vomit?',
    },
  },
  {
    id: 7,
    weight: 4,
    text: {
      gu: 'મોઢાનું કેન્સર: તમને નીચેનામાંથી કોઈ ચિહ્નો છે? (સફેદ-લાલ ડાઘ / અલ્સર કે છાલું / મોઢા કે ગળામાં ગાંઠ / મોઢું ઓછું ખૂલવું)',
      hi: 'मुँह का कैंसर: क्या आपमें इनमें से कोई लक्षण है? (सफ़ेद-लाल दाग / अल्सर या छाला / मुँह या गले में गाँठ / मुँह कम खुलना)',
      en: 'Mouth cancer: Do you have any of these signs? (white or red patch / ulcer or sore / lump in the mouth or neck / reduced mouth opening)',
    },
  },
  {
    id: 8,
    weight: 4,
    text: {
      gu: 'આંતરડા (કોલો-રેક્ટલ) કેન્સર: તમને નીચેનામાંથી કોઈ છે? (સંડાસમાં લોહી / લાંબા સમયથી કબજિયાત કે ઝાડા / પેટમાં ગાંઠ કે સોજો / ખૂબ વજન ઘટવું)',
      hi: 'आँत (कोलो-रेक्टल) का कैंसर: क्या आपमें इनमें से कुछ है? (मल में खून / लंबे समय से कब्ज़ या दस्त / पेट में गाँठ या सूजन / बहुत वज़न घटना)',
      en: 'Bowel (colorectal) cancer: Do you have any of these? (blood in stool / long-standing constipation or diarrhoea / lump or swelling in the abdomen / major weight loss)',
    },
  },
  {
    id: 9,
    weight: 4,
    text: {
      gu: 'પ્રોસ્ટેટ કેન્સર (પુરુષ માટે): શું તમને પેશાબ અટકીને આવે કે વધુ જોર લગાડવું પડે છે?',
      hi: 'प्रोस्टेट कैंसर (पुरुषों के लिए): क्या पेशाब रुक-रुक कर आता है या ज़्यादा ज़ोर लगाना पड़ता है?',
      en: 'Prostate cancer (men): Does your urine flow stop and start, or do you have to strain to pass urine?',
    },
  },
  {
    id: 10,
    weight: 4,
    text: {
      gu: 'સ્તન કેન્સર (મહિલાઓ માટે): તમને નીચેનામાંથી કોઈ ચિહ્નો છે? (સ્તન કે બગલમાં ગાંઠ / નિપ્પલમાંથી લોહી / ચામડીમાં સોજો, લાલાશ કે ઉપસવું / એક બાજુનું નિપ્પલ અંદર જતું રહેવું)',
      hi: 'स्तन कैंसर (महिलाओं के लिए): क्या आपमें इनमें से कोई लक्षण है? (स्तन या बगल में गाँठ / निप्पल से खून / त्वचा में सूजन, लालिमा या उभार / एक तरफ़ का निप्पल अंदर चला जाना)',
      en: 'Breast cancer (women): Do you have any of these signs? (lump in the breast or armpit / bleeding from the nipple / swelling, redness or puckering of the skin / one nipple turning inward)',
    },
  },
  {
    id: 11,
    weight: 4,
    text: {
      gu: 'ગર્ભાશય (સર્વિક્સ)નું કેન્સર: તમને નીચેનામાંથી કોઈ ચિહ્નો છે? (યોનિમાંથી દુર્ગંધ મારતો સ્રાવ / અસામાન્ય બ્લીડીંગ જેમ કે બે માસિક વચ્ચે, સેક્સ પછી, મેનોપોઝ પછી)',
      hi: 'गर्भाशय (सर्विक्स) का कैंसर: क्या आपमें इनमें से कोई लक्षण है? (योनि से बदबूदार स्राव / असामान्य रक्तस्राव जैसे दो माहवारी के बीच, सेक्स के बाद, रजोनिवृत्ति के बाद)',
      en: 'Cervical cancer: Do you have any of these signs? (foul-smelling vaginal discharge / abnormal bleeding such as between periods, after sex, or after menopause)',
    },
  },
  {
    id: 12,
    weight: 4,
    text: {
      gu: 'ફેફસાનું કેન્સર: તમને નીચેનામાંથી કોઈ ચિહ્નો છે? (ખૂબ ખાંસી સાથે ગળફામાં લોહી, છાતીમાં દુખાવો)',
      hi: 'फेफड़ों का कैंसर: क्या आपमें इनमें से कोई लक्षण है? (बहुत खाँसी के साथ बलगम में खून, छाती में दर्द)',
      en: 'Lung cancer: Do you have any of these signs? (heavy cough with blood in the phlegm, chest pain)',
    },
  },
  {
    id: 13,
    weight: 4,
    text: {
      gu: 'લોહીનું કેન્સર: તમને વારંવાર તાવ, શરીરમાં કળતર, થોડું વાગવાથી લોહીનું બંધ ન થવું — આમાંથી કોઈ છે?',
      hi: 'खून का कैंसर: क्या आपको बार-बार बुखार, शरीर में दर्द, या हल्की चोट पर भी खून बंद न होना — इनमें से कुछ है?',
      en: 'Blood cancer: Do you have frequent fever, body aches, or bleeding that does not stop after a minor injury?',
    },
  },
];

/**
 * Chapter 2 points whose videos introduce the self-screening: one for men, one for women.
 * Read from the Sheet, so changing the video link there changes it here. Which point each
 * one is can be changed in the `screening_settings` tab; these are the built-in values.
 */
export const INTRO_VIDEO_KEYS = ['male', 'female'] as const;
export type IntroVideoKey = (typeof INTRO_VIDEO_KEYS)[number];
export type IntroPoints = Record<IntroVideoKey, string>;
export const DEFAULT_INTRO_POINTS: IntroPoints = { male: 'signs-self-check-10', female: 'signs-self-check-3' };

export interface IntroVideo {
  key: IntroVideoKey;
  id: string;
  fallback: boolean;
}

/** The reader's own-language video, else the Gujarati one (flagged so the page can say so), else none. */
export function pickIntroVideo(
  videos: Partial<Record<Lang, string>> | undefined,
  lang: Lang,
): { id: string; fallback: boolean } | null {
  const own = videos?.[lang];
  if (own) return { id: own, fallback: false };
  const gu = videos?.gu;
  return gu ? { id: gu, fallback: true } : null;
}

/**
 * Built-in link from each question to the chapter 2 point that explains it. Copied onto the questions below;
 * the live link is the `point_id` / `images_only` columns of the `screening_questions` tab.
 * Which chapter 2 point explains each question. "Learn more" under the question shows that
 * point's text and images, read from the Sheet. `imagesOnly` is for point 10, whose text is just
 * a list of video names and means nothing without the videos.
 * Q5-13 map one to one; Q1-4 are general, so they use the closest point (tobacco, weight loss, HPV / partners).
 */
const BUILT_IN_QUESTION_POINTS: Record<number, { pointId: string; imagesOnly?: boolean }> = {
  1: { pointId: 'signs-self-check-10', imagesOnly: true }, // who should be screened, and which tests
  2: { pointId: 'signs-self-check-1' }, // tobacco / pan masala (oral cancer)
  3: { pointId: 'signs-self-check-3' }, // unprotected sex, oral sex, HPV
  4: { pointId: 'signs-self-check-6' }, // major weight loss (bowel cancer)
  5: { pointId: 'signs-self-check-4' }, // voice box
  6: { pointId: 'signs-self-check-5' }, // food pipe
  7: { pointId: 'signs-self-check-1' }, // mouth
  8: { pointId: 'signs-self-check-6' }, // bowel
  9: { pointId: 'signs-self-check-7' }, // prostate
  10: { pointId: 'signs-self-check-2' }, // breast
  11: { pointId: 'signs-self-check-3' }, // cervix
  12: { pointId: 'signs-self-check-8' }, // lung
  13: { pointId: 'signs-self-check-9' }, // blood
};

/** The built-in questions, each with its guide point. Used when the `screening_questions` tab is missing or empty. */
export const SCREENING_QUESTIONS: ScreeningQuestion[] = BASE_QUESTIONS.map(q => ({ ...q, ...BUILT_IN_QUESTION_POINTS[q.id] }));

export interface QuestionInfo {
  text: string;
  images: string[];
  /** YouTube id of this question's own video, from the Sheet. */
  videoId?: string;
}

/** The reader's language for the point's text and images, else Gujarati (the source language). */
export function pickQuestionInfo(point: RawPoint | undefined, lang: Lang, imagesOnly = false): QuestionInfo | null {
  if (!point) return null;
  const text = imagesOnly ? '' : point.texts[lang] || point.texts.gu || '';
  const images = point.images[lang]?.length ? point.images[lang]! : point.images.gu || [];
  return text || images.length ? { text, images } : null;
}

/**
 * What "Learn more" shows for a question: the pictures and video typed against the question in the Sheet
 * (reader's language, else Gujarati), over the guide point's text and pictures. The question's own pictures
 * replace the point's; a question with none keeps the point's. Null when there is nothing to show.
 */
export function questionInfoFor(question: ScreeningQuestion, fromPoint: QuestionInfo | null, lang: Lang): QuestionInfo | null {
  const own = question.images?.[lang]?.length ? question.images[lang]! : question.images?.gu || [];
  const videoId = question.videos?.[lang] || question.videos?.gu;
  const images = own.length ? own : fromPoint?.images || [];
  const text = fromPoint?.text || '';
  if (!text && images.length === 0 && !videoId) return null;
  return { text, images, ...(videoId ? { videoId } : {}) };
}

export const MAX_SCORE = SCREENING_QUESTIONS.reduce((s, q) => s + q.weight, 0);

/** Roles that are asked to take the screening (values as stored in the Sheet). */
export const SCREENING_ROLES: readonly string[] = ['Normal Person', 'Relative of Patient'];

/** True when this role is asked to take the screening. `roles` comes from the Sheet; the built-in list is the default. */
export function needsScreening(role: string | null | undefined, roles: readonly string[] = SCREENING_ROLES): boolean {
  const value = (role || '').trim();
  // Registration saves "Other" with what was typed: "Other: Driver"
  return roles.includes(value.startsWith('Other:') ? 'Other' : value);
}

export function isBand(v: unknown): v is Band {
  return v === 'none' || v === 'screen' || v === 'doctor';
}

export function bandFor(score: number, thresholds: BandThresholds = DEFAULT_THRESHOLDS): Band {
  if (score >= thresholds.doctor) return 'doctor';
  if (score >= thresholds.screen) return 'screen';
  return 'none';
}

/**
 * Scores a full set of answers. Returns null unless every question has a yes/no answer,
 * so a partially filled form can never be saved as "low risk".
 */
export function scoreAnswers(
  answers: Record<number, boolean>,
  config: ScreeningConfig = DEFAULT_SCREENING_CONFIG,
): { score: number; band: Band } | null {
  let score = 0;
  for (const q of config.questions) {
    const a = answers[q.id];
    if (typeof a !== 'boolean') return null;
    if (a) score += q.weight;
  }
  return { score, band: bandFor(score, config.thresholds) };
}

/** Compact form for the Sheet: "1:Y,2:N,...". */
export function serializeAnswers(answers: Record<number, boolean>, questions: ScreeningQuestion[] = SCREENING_QUESTIONS): string {
  return questions.map(q => `${q.id}:${answers[q.id] ? 'Y' : 'N'}`).join(',');
}

/** Inverse of serializeAnswers: "1:Y,2:N" -> { 1: true, 2: false }. Unknown or malformed parts are skipped. */
export function parseAnswers(raw: string | undefined, questions: ScreeningQuestion[] = SCREENING_QUESTIONS): Record<number, boolean> {
  const out: Record<number, boolean> = {};
  for (const part of (raw || '').split(',')) {
    const [id, v] = part.trim().split(':');
    const n = parseInt(id, 10);
    if (questions.some(q => q.id === n) && (v === 'Y' || v === 'N')) out[n] = v === 'Y';
  }
  return out;
}

export interface BandCopy {
  title: string;
  advice: string;
}

export type BandCopyMap = Record<Band, Record<Lang, BandCopy>>;

/** Built-in result wording; the live wording is the title_* / advice_* columns of the `screening_bands` tab. */
export const BANDS: BandCopyMap = {
  none: {
    gu: { title: 'હાલમાં જોખમ નથી', advice: 'તમને કેન્સરને લગતા કોઈ જોખમ પરિબળ હાલમાં નથી. સારી જીવનશૈલી ચાલુ રાખો.' },
    hi: { title: 'अभी कोई जोखिम नहीं', advice: 'अभी आपमें कैंसर से जुड़ा कोई जोखिम कारक नहीं है। अच्छी जीवनशैली जारी रखें।' },
    en: { title: 'No risk factors right now', advice: 'You have no cancer-related risk factors at present. Keep up a healthy lifestyle.' },
  },
  screen: {
    gu: { title: 'સ્ક્રીનીંગ ટેસ્ટ કરાવો', advice: 'સ્ક્રીનીંગ ટેસ્ટ કરાવી ચિંતા મુક્ત થાઓ.' },
    hi: { title: 'स्क्रीनिंग टेस्ट कराएँ', advice: 'स्क्रीनिंग टेस्ट कराकर चिंता-मुक्त हो जाएँ।' },
    en: { title: 'Get a screening test', advice: 'Get a screening test done and put your mind at ease.' },
  },
  doctor: {
    gu: { title: 'ડૉક્ટરને તરત બતાવો', advice: 'ડૉક્ટરને તરત બતાવો અને ટેસ્ટ કરાવી લો.' },
    hi: { title: 'तुरंत डॉक्टर को दिखाएँ', advice: 'तुरंत डॉक्टर को दिखाएँ और टेस्ट करा लें।' },
    en: { title: 'See a doctor now', advice: 'Show yourself to a doctor right away and get tested.' },
  },
};

export interface RecommendedTests {
  who: string;
  tests: string[];
}
export type RecommendedTestsByLang = Record<Lang, RecommendedTests>;

/** Built-in list; the live one is the `screening_tests` tab plus the who_* rows of `screening_settings`. */
export const RECOMMENDED_TESTS: RecommendedTestsByLang = {
  gu: {
    who: 'કોણે કરાવવા: 40 વર્ષથી વધુ ઉંમર / ફેમિલીમાં કોઈને કેન્સર / વ્યસન / કોઈ ચિહ્ન',
    tests: [
      'સ્તનનું કેન્સર: મેમોગ્રાફી (સ્ત્રી)',
      'ગર્ભાશયનું કેન્સર: પેપ સ્મીયર (સ્ત્રી)',
      'પ્રોસ્ટેટ કેન્સર: લોહીમાં PSA ટેસ્ટ (પુરુષ)',
      'લોહીનું કેન્સર: CBC',
      'ફેફસાનું કેન્સર: X-Ray Chest',
      'આંતરડાનું કેન્સર: સંડાસમાં લોહીનો ટેસ્ટ',
      'પેટમાં કોઈ કેન્સર: પેટની સોનોગ્રાફી',
    ],
  },
  hi: {
    who: 'किसे कराने चाहिए: 40 वर्ष से अधिक उम्र / परिवार में किसी को कैंसर / कोई लत / कोई लक्षण',
    tests: [
      'स्तन कैंसर: मैमोग्राफी (महिला)',
      'गर्भाशय का कैंसर: पैप स्मीयर (महिला)',
      'प्रोस्टेट कैंसर: खून में PSA टेस्ट (पुरुष)',
      'खून का कैंसर: CBC',
      'फेफड़ों का कैंसर: X-Ray Chest',
      'आँत का कैंसर: मल में खून की जाँच',
      'पेट का कोई कैंसर: पेट की सोनोग्राफी',
    ],
  },
  en: {
    who: 'Who should get tested: age above 40 / cancer in the family / any addiction / any warning sign',
    tests: [
      'Breast cancer: Mammography (women)',
      'Cervical cancer: Pap smear (women)',
      'Prostate cancer: PSA blood test (men)',
      'Blood cancer: CBC',
      'Lung cancer: Chest X-ray',
      'Bowel cancer: Stool test for blood',
      'Abdominal cancers: Abdominal sonography',
    ],
  },
};

/**
 * Lowest score that lands in each band. Below `screen` is "none".
 * Built-in values follow the brochure: 0 = none, 1-3 = screen, 4 and above = doctor.
 */
export interface BandThresholds {
  screen: number;
  doctor: number;
}

/** Everything about screening that the Sheet can change. */
export interface ScreeningConfig {
  /** Every question, including ones switched off, so saved answers can still be labelled. */
  allQuestions: ScreeningQuestion[];
  questions: ScreeningQuestion[];
  thresholds: BandThresholds;
  /** Result title and advice per band and language. */
  bandCopy: BandCopyMap;
  /** "Who should be tested" line and the list of tests, per language. */
  tests: RecommendedTestsByLang;
  /** Guide points whose videos introduce the screening. */
  introPoints: IntroPoints;
  /** Roles asked to take the screening. */
  roles: string[];
}

export const DEFAULT_THRESHOLDS: BandThresholds = { screen: 1, doctor: 4 };

export const DEFAULT_SCREENING_CONFIG: ScreeningConfig = {
  questions: SCREENING_QUESTIONS,
  allQuestions: SCREENING_QUESTIONS,
  thresholds: DEFAULT_THRESHOLDS,
  bandCopy: BANDS,
  tests: RECOMMENDED_TESTS,
  introPoints: DEFAULT_INTRO_POINTS,
  roles: [...SCREENING_ROLES],
};

interface ScreeningUi {
  title: string;
  intro: string;
  /** Shown under the intro videos when they are not in the reader's language. */
  videoNote: string;
  /** Titles above the two intro videos. */
  videoTitles: Record<IntroVideoKey, string>;
  start: string;
  learnMore: string;
  later: string;
  yes: string;
  no: string;
  back: string;
  progress: (n: number, total: number) => string;
  submitting: string;
  submitFailed: string;
  yourScore: string;
  whatNext: string;
  testsTitle: string;
  disclaimer: string;
  retake: string;
  continueReading: string;
  takenOn: (d: string) => string;
  bannerTitle: string;
  bannerText: string;
  bannerCta: string;
  menuScore: (score: number, band: string) => string;
  menuNotTaken: string;
  menuTake: string;
  menuOptional: string;
  menuRetake: string;
  riskTitle: string;
  riskPending: string;
  riskTake: string;
  riskView: string;
  notRegistered: string;
}

export const SCREENING_UI: Record<Lang, ScreeningUi> = {
  gu: {
    title: 'કેન્સર સ્વ-તપાસ',
    intro: 'ઘરે બેઠા 2 મિનિટમાં {count} સરળ પ્રશ્નોના હા/ના જવાબ આપો અને જાણો કે તમારે ટેસ્ટ કરાવવાની જરૂર છે કે નહીં.',
    videoNote: '',
    videoTitles: { male: 'પુરુષો માટે વિડીયો', female: 'મહિલાઓ માટે વિડીયો' },
    start: 'શરૂ કરો',
    learnMore: 'વધુ જાણો',
    later: 'પછીથી કરીશ',
    yes: 'હા',
    no: 'ના',
    back: 'પાછળ',
    progress: (n, t) => `પ્રશ્ન ${n} / ${t}`,
    submitting: 'સેવ થઈ રહ્યું છે…',
    submitFailed: 'સેવ ન થઈ શક્યું. ફરી પ્રયાસ કરો.',
    yourScore: 'તમારો સ્કોર',
    whatNext: 'આગળ શું કરવું?',
    testsTitle: 'કેન્સરના સ્ક્રીનીંગ ટેસ્ટ',
    disclaimer: 'આ તપાસ નિદાન નથી. કોઈ પણ ચિહ્ન કે શંકા હોય તો ડૉક્ટરની સલાહ લો.',
    retake: 'ફરીથી તપાસ કરો',
    continueReading: 'વાંચવાનું ચાલુ રાખો',
    takenOn: d => `તપાસની તારીખ: ${d}`,
    bannerTitle: 'તમારી કેન્સર સ્વ-તપાસ બાકી છે',
    bannerText: 'ફક્ત {count} હા/ના પ્રશ્નો, 2 મિનિટ.',
    bannerCta: 'હમણાં કરો',
    menuScore: (s, b) => `સ્ક્રીનીંગ સ્કોર: ${s} — ${b}`,
    menuNotTaken: 'સ્વ-તપાસ બાકી છે',
    menuTake: 'સ્વ-તપાસ કરો',
    menuOptional: 'સ્વ-તપાસ કરો (વૈકલ્પિક)',
    menuRetake: 'ફરીથી તપાસ કરો',
    riskTitle: 'તમારો જોખમ સ્કોર',
    riskPending: 'તમારી સ્વ-તપાસ હજી બાકી છે',
    riskTake: 'સ્વ-તપાસ કરો',
    riskView: 'પરિણામ જુઓ',
    notRegistered: 'સ્વ-તપાસ માટે પહેલાં નોંધણી કરો.',
  },
  hi: {
    title: 'कैंसर स्व-जाँच',
    intro: 'घर बैठे 2 मिनट में {count} आसान सवालों के हाँ/ना में जवाब दें और जानें कि आपको टेस्ट कराने की ज़रूरत है या नहीं।',
    videoNote: 'ये वीडियो गुजराती में हैं।',
    videoTitles: { male: 'पुरुषों के लिए वीडियो', female: 'महिलाओं के लिए वीडियो' },
    start: 'शुरू करें',
    learnMore: 'और जानें',
    later: 'बाद में करूँगा',
    yes: 'हाँ',
    no: 'नहीं',
    back: 'पीछे',
    progress: (n, t) => `सवाल ${n} / ${t}`,
    submitting: 'सेव हो रहा है…',
    submitFailed: 'सेव नहीं हो सका। फिर से कोशिश करें।',
    yourScore: 'आपका स्कोर',
    whatNext: 'आगे क्या करें?',
    testsTitle: 'कैंसर के स्क्रीनिंग टेस्ट',
    disclaimer: 'यह जाँच निदान नहीं है। कोई भी लक्षण या शंका हो तो डॉक्टर की सलाह लें।',
    retake: 'फिर से जाँच करें',
    continueReading: 'पढ़ना जारी रखें',
    takenOn: d => `जाँच की तारीख: ${d}`,
    bannerTitle: 'आपकी कैंसर स्व-जाँच बाकी है',
    bannerText: 'सिर्फ़ {count} हाँ/ना सवाल, 2 मिनट।',
    bannerCta: 'अभी करें',
    menuScore: (s, b) => `स्क्रीनिंग स्कोर: ${s} — ${b}`,
    menuNotTaken: 'स्व-जाँच बाकी है',
    menuTake: 'स्व-जाँच करें',
    menuOptional: 'स्व-जाँच करें (वैकल्पिक)',
    menuRetake: 'फिर से जाँच करें',
    riskTitle: 'आपका जोखिम स्कोर',
    riskPending: 'आपकी स्व-जाँच अभी बाकी है',
    riskTake: 'स्व-जाँच करें',
    riskView: 'नतीजा देखें',
    notRegistered: 'स्व-जाँच के लिए पहले पंजीकरण करें।',
  },
  en: {
    title: 'Cancer self-screening',
    intro: 'Answer {count} simple yes/no questions in 2 minutes at home and find out whether you should get tested.',
    videoNote: 'These videos are in Gujarati.',
    videoTitles: { male: 'Video for men', female: 'Video for women' },
    start: 'Start',
    learnMore: 'Learn more',
    later: "I'll do it later",
    yes: 'Yes',
    no: 'No',
    back: 'Back',
    progress: (n, t) => `Question ${n} of ${t}`,
    submitting: 'Saving…',
    submitFailed: 'Could not save. Please try again.',
    yourScore: 'Your score',
    whatNext: 'What next?',
    testsTitle: 'Cancer screening tests',
    disclaimer: 'This check is not a diagnosis. If you have any sign or doubt, consult a doctor.',
    retake: 'Take it again',
    continueReading: 'Continue reading',
    takenOn: d => `Taken on ${d}`,
    bannerTitle: 'Your cancer self-screening is pending',
    bannerText: 'Just {count} yes/no questions, 2 minutes.',
    bannerCta: 'Take it now',
    menuScore: (s, b) => `Screening score: ${s} — ${b}`,
    menuNotTaken: 'Self-screening pending',
    menuTake: 'Take self-screening',
    menuOptional: 'Take self-screening (optional)',
    menuRetake: 'Take it again',
    riskTitle: 'Your risk score',
    riskPending: 'Your self-screening is still pending',
    riskTake: 'Take self-screening',
    riskView: 'View result',
    notRegistered: 'Please register first to take the self-screening.',
  },
};

/** Cookie names shared by the API, the status hook and sign-out. */
/** Puts the live number of questions into wording such as `intro` and `bannerText`. */
export const withCount = (text: string, count: number) => text.replace('{count}', String(count));

export const SCREENING_COOKIES = {
  score: 'qr_screening_score',
  band: 'qr_screening_band',
  at: 'qr_screening_at',
  prompted: 'qr_screening_prompted',
} as const;
