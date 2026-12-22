import { SITE_NAME } from './site';
import type { Lang } from './languages';

/**
 * Homepage copy, taken from "Community Oncology - For Homepage.docx", in every supported language.
 * Kept in one place so it can be edited (or translated) without touching the layout.
 * Facts that never change with language (helpline, figures, colours, supporters) are shared below.
 */
export interface HomeCopy {
  eyebrow: string;
  title: string;
  tagline: string;
  helpline: { label: string; number: string; tel: string };
  stats: { value: string; label: string }[];
  audiencesTitle: string;
  audiencesLead: string;
  audiences: { icon: string; title: string; program: string; text: string; accent: string }[];
  highlightsTitle: string;
  highlights: string[];
  /** Expandable list of every chapter and point title. */
  outline: { title: string; show: string; hide: string; expandAll: string; collapseAll: string };
  impactLabel: string;
  journeyTitle: string;
  journeyText: string;
  registerCta: string;
  /** Accessible name of the intro video's play button. */
  videoLabel: string;
  supportedByTitle: string;
  supportedBy: string[];
}

export const HELPLINE = { number: '+91 9099902211', tel: '+919099902211' };
export const SUPPORTED_BY = ['Harikrushna Cancer Foundation, Mehsana', 'Shashwat Oncocare LLP', 'Trivedi Oncodigital LLP'];
export const STAT_VALUES = ['8', '65,000+', '10,000+', '1,00,000+', '3', '10+'];
const AUDIENCE = [
  { icon: '💙', accent: '#4F9CF9' },
  { icon: '🔍', accent: '#2ECC71' },
  { icon: '🧑‍⚕️', accent: '#F39C12' },
  { icon: '🏥', accent: '#7C8CF8' },
  { icon: '🏛️', accent: '#9B59B6' },
];

const stats = (labels: string[]) => labels.map((label, i) => ({ value: STAT_VALUES[i], label }));
const audiences = (rows: { title: string; program: string; text: string }[]) =>
  rows.map((r, i) => ({ ...AUDIENCE[i], ...r }));

const en: HomeCopy = {
  eyebrow: SITE_NAME,
  title: 'Capacity Building Program to Bridge Gaps in Cancer Care',
  tagline: 'Education & Support for Everyone - Anywhere!',
  helpline: { label: 'Cancer Helpline', ...HELPLINE },
  stats: stats([
    'years of experience',
    'cancer patients supported',
    'health workers educated',
    'normal persons screened',
    'districts adopted',
    'hospitals supported',
  ]),
  audiencesTitle: 'Who can benefit?',
  audiencesLead: 'One program, with a path for everyone: self-learn and self-help, or personalised assistance.',
  audiences: audiences([
    {
      title: 'Cancer patients & relatives',
      program: 'Patient education & support',
      text: 'Understand every practical aspect of the treatment journey and support yourself with confidence through a long, uncertain and difficult phase of life. Needy patients also get personalised help through our helpline and weekly tele-support.',
    },
    {
      title: 'Normal person',
      program: 'Awareness & self-screening',
      text: 'Learn the common signs of cancer and evaluate your own risk with a simple 10-minute self-test on your mobile.',
    },
    {
      title: 'Primary health worker',
      program: 'Diagnosis & supportive care',
      text: 'Three structured levels that help you master community oncology: prevention, detection, treatment support, rehabilitation and supportive care. Learn on your own or through seminars, and earn a certificate.',
    },
    {
      title: 'Oncologists & cancer hospitals',
      program: 'Patient connect programme',
      text: 'Set up a personalised support programme for your patients and improve care. We train your local staff and provide the material. We have no access to your patient data: the programme runs at your hospital, with us as back-end support.',
    },
    {
      title: 'Government & NGO',
      program: 'District cancer control',
      text: 'A structured, modular district programme that uses existing infrastructure, has fixed costs and can reach thousands of patients. It can scale to state and national level and build a comprehensive cancer registry.',
    },
  ]),
  highlightsTitle: 'Program highlights',
  outline: { title: 'What you will find in the guidebook', show: 'Show all chapters', hide: 'Hide chapters', expandAll: 'Expand all', collapseAll: 'Collapse all' },
  highlights: [
    'Designed by oncologists, so the content is authentic',
    'Multiple local languages, easy for everyone to understand',
    'Self-learn and self-help: simple, structured information',
    'Every aspect of cancer support: self-testing, diagnosis, surgery, radiotherapy, chemotherapy, rehabilitation and palliation (end-of-life care)',
    'Support for all types of cancer',
    'Cancer-specific issues: diet, pain, tracheostomy, colostomy, lymphedema, emotional well-being and more',
    'Overview of treatment protocols for common cancers',
    'Text, images and videos for each of over 100 points covering every aspect of supportive care',
    'Weekly SMS with education content',
    'Downloadable, printable PDF brochure for day-to-day use',
  ],
  impactLabel: 'Our impact',
  journeyTitle: 'Begin your self-support journey',
  journeyText:
    'Register for free, choose your language and learn at your own pace, with simple guidance on every step of cancer care.',
  registerCta: 'Register and Self Support',
  videoLabel: 'Watch the introduction video',
  supportedByTitle: 'Supported by',
  supportedBy: SUPPORTED_BY,
};

// Gujarati follows the client's handwritten corrections (DRNT-1); Hindi mirrors it and still needs review.
// The client's card text is shorter than the English on purpose.
const hi: HomeCopy = {
  eyebrow: SITE_NAME,
  title: 'कैंसर के इलाज को ज़्यादा असरदार बनाने के लिए एजुकेशन और सपोर्ट प्रोग्राम',
  tagline: 'सबके लिए - कहीं भी!',
  helpline: { label: 'कैंसर हेल्पलाइन', ...HELPLINE },
  stats: stats([
    'वर्षों का अनुभव',
    'कैंसर मरीज़ों को सपोर्ट',
    'हेल्थ वर्कर्स को ट्रेनिंग',
    'आम लोगों की स्क्रीनिंग',
    'ज़िले गोद लिए',
    'अस्पतालों को सपोर्ट',
  ]),
  audiencesTitle: 'किसे फ़ायदा होगा?',
  audiencesLead: 'एक ही प्रोग्राम, सबके लिए रास्ता: खुद सीखें और अपनी मदद करें, या पर्सनल सहायता पाएँ।',
  audiences: audiences([
    {
      title: 'कैंसर के मरीज़ और उनके परिवार वाले',
      program: 'पेशेंट एजुकेशन और सपोर्ट',
      text: 'इलाज के सफ़र के हर जटिल पहलू को समझें और ज़िंदगी के इस लंबे, अनिश्चित और मुश्किल दौर में आत्मविश्वास के साथ खुद को सँभालें। ज़रूरतमंद मरीज़ों को हमारी हेल्पलाइन और हर हफ़्ते के टेली-सपोर्ट से पर्सनल मदद भी मिलती है।',
    },
    {
      title: 'सामान्य व्यक्ति',
      program: 'जागरूकता और स्व-जाँच',
      text: 'कैंसर के आम लक्षण जानें और अपने मोबाइल पर 10 मिनट के आसान सेल्फ़-टेस्ट से अपना रिस्क जाँचें।',
    },
    {
      title: 'प्राइमरी हेल्थ वर्कर',
      program: 'निदान और सपोर्टिव केयर',
      text: 'हमारे तीन लेवल के एजुकेशन कोर्स से कैंसर सपोर्ट की पूरी जानकारी पाएँ। इसमें निदान, इलाज के दौरान सहायता और रिकवरी, और आखिरी समय में देखभाल - सभी मुद्दे शामिल हैं।',
    },
    {
      title: 'कैंसर विशेषज्ञ और कैंसर अस्पताल',
      program: 'पेशेंट कनेक्ट प्रोग्राम',
      text: 'अपने अस्पताल में मरीज़ों के लिए पर्सनल असिस्टेंस प्रोग्राम शुरू करें। हर मरीज़ को पूरे इलाज के दौरान नेविगेशन और सपोर्टिव केयर दें। आपके स्टाफ की ट्रेनिंग के बाद पूरा प्रोग्राम लोकल लेवल पर चलता है और हमारे पास मरीज़ का कोई डेटा नहीं आता।',
    },
    {
      title: 'सरकार और एनजीओ',
      program: 'डिस्ट्रिक्ट कैंसर कंट्रोल',
      text: 'पूरे ज़िले में कैंसर सपोर्टिव केयर शुरू करके हज़ारों मरीज़ों को सहायता दी जा सकती है। यह डिस्ट्रिक्ट कैंसर कंट्रोल प्रोग्राम एक मॉड्यूलर प्रोग्राम है, जिसे पूरे राज्य या देश में लागू किया जा सकता है। एक ज़िले में प्रोग्राम चलाने का खर्च भी फ़िक्स है।',
    },
  ]),
  highlightsTitle: 'प्रोग्राम की खास बातें',
  outline: { title: 'गाइडबुक में आपको क्या मिलेगा', show: 'सभी अध्याय देखें', hide: 'अध्याय छिपाएँ', expandAll: 'सब खोलें', collapseAll: 'सब बंद करें' },
  highlights: [
    'कैंसर विशेषज्ञों का तैयार किया हुआ, इसलिए जानकारी भरोसेमंद है',
    'कई स्थानीय भाषाएँ, सबके लिए समझने में आसान',
    'खुद सीखें, अपनी मदद करें: आसान और सिलसिलेवार जानकारी',
    'कैंसर सपोर्ट का हर पहलू: सेल्फ़-टेस्ट, निदान, सर्जरी, रेडियोथेरेपी, कीमोथेरेपी, रिहैबिलिटेशन और पैलिएटिव केयर (आखिरी समय में देखभाल)',
    'हर तरह के कैंसर के लिए सपोर्ट',
    'कैंसर से जुड़ी विशेष समस्याएँ: आहार, दर्द, ट्रेकियोस्टोमी, कोलोस्टोमी, लिम्फेडेमा, भावनात्मक स्वास्थ्य और बहुत कुछ',
    'आम कैंसर के ट्रीटमेंट प्रोटोकॉल की जानकारी',
    'सपोर्टिव केयर के हर पहलू पर 100 से ज़्यादा मुद्दे, हर मुद्दे के लिए लिखित जानकारी, चित्र और वीडियो',
    'हर हफ़्ते एजुकेशन वाले मोबाइल मैसेज',
    'रोज़ के इस्तेमाल के लिए PDF बुकलेट, जिसे डाउनलोड और प्रिंट कर सकते हैं',
  ],
  impactLabel: 'हमारा प्रभाव',
  journeyTitle: 'अपनी सेल्फ़-सपोर्ट यात्रा शुरू करें',
  journeyText:
    'फ़्री रजिस्ट्रेशन करें, अपनी भाषा चुनें और कैंसर देखभाल के हर कदम पर आसान गाइडेंस के साथ अपनी रफ़्तार से सीखें।',
  registerCta: 'रजिस्टर करें और अपनी मदद करें',
  videoLabel: 'परिचय वीडियो देखें',
  supportedByTitle: 'सहयोगी संस्थाएँ',
  supportedBy: SUPPORTED_BY,
};

const gu: HomeCopy = {
  eyebrow: SITE_NAME,
  title: 'કેન્સરની સારવારની અસરકારકતા વધારવા માટેનો એજ્યુકેશન અને સપોર્ટ પ્રોગ્રામ',
  tagline: 'બધા માટે - ગમે ત્યાં!',
  helpline: { label: 'કેન્સર હેલ્પલાઇન', ...HELPLINE },
  stats: stats([
    'વર્ષનો અનુભવ',
    'કેન્સર દર્દીઓને સપોર્ટ',
    'હેલ્થ વર્કર્સને ટ્રેનિંગ',
    'સામાન્ય લોકોનું સ્ક્રીનિંગ',
    'જિલ્લા દત્તક લીધા',
    'હોસ્પિટલોને સપોર્ટ',
  ]),
  audiencesTitle: 'કોને ફાયદો થશે?',
  audiencesLead: 'એક જ પ્રોગ્રામ, દરેક માટે રસ્તો: જાતે શીખો અને પોતાની મદદ કરો, અથવા પર્સનલ સહાય મેળવો.',
  audiences: audiences([
    {
      title: 'કેન્સરના દર્દીઓ અને તેમના સગાંવહાલાં',
      program: 'પેશન્ટ એજ્યુકેશન અને સપોર્ટ',
      text: 'સારવારની સફરના દરેક જટિલ પાસાને સમજો અને જીવનના આ લાંબા, અનિશ્ચિત અને કપરા સમયમાં આત્મવિશ્વાસ સાથે પોતાને સંભાળો. જરૂરિયાતમંદ દર્દીઓને અમારી હેલ્પલાઇન અને દર અઠવાડિયે ટેલી-સપોર્ટ દ્વારા પર્સનલ મદદ પણ મળે છે.',
    },
    {
      title: 'સામાન્ય વ્યક્તિ',
      program: 'જાગૃતિ અને સ્વ-તપાસ',
      text: 'કેન્સરના સામાન્ય લક્ષણો જાણો અને તમારા મોબાઇલ પર 10 મિનિટની સરળ સેલ્ફ-ટેસ્ટથી તમારું રિસ્ક ચેક કરો.',
    },
    {
      title: 'પ્રાઇમરી હેલ્થ વર્કર',
      program: 'નિદાન અને સપોર્ટિવ કેર',
      text: 'અમારા ત્રણ લેવલના એજ્યુકેશન કોર્સ દ્વારા કેન્સર સપોર્ટની સંપૂર્ણ માહિતી મેળવો. આમાં નિદાન, સારવાર દરમિયાન સહાય અને રિકવરી અને છેલ્લા સમયમાં સંભાળ - બધા મુદ્દાઓ આવરી લેવાયા છે.',
    },
    {
      title: 'કેન્સર નિષ્ણાતો અને કેન્સર હોસ્પિટલો',
      program: 'પેશન્ટ કનેક્ટ પ્રોગ્રામ',
      text: 'તમારી હોસ્પિટલમાં દર્દીઓ માટે પર્સનલ આસિસ્ટન્સ પ્રોગ્રામ ચાલુ કરો. દરેક દર્દીને સંપૂર્ણ સારવાર દરમિયાન નેવિગેશન અને સપોર્ટિવ કેર આપો. આખો પ્રોગ્રામ તમારા સ્ટાફની ટ્રેનિંગ પછી લોકલ લેવલે ચાલે છે અને અમારી પાસે દર્દીનો કોઈ ડેટા નથી આવતો.',
    },
    {
      title: 'સરકાર અને NGO',
      program: 'ડિસ્ટ્રિક્ટ કેન્સર કંટ્રોલ',
      text: 'સમગ્ર જિલ્લામાં કેન્સર સપોર્ટિવ કેર સ્થાપિત કરી હજારો દર્દીઓને સહાય આપી શકાય. આ ડિસ્ટ્રિક્ટ કેન્સર કંટ્રોલ પ્રોગ્રામ એક મોડ્યુલર પ્રોગ્રામ છે, જે આખા સ્ટેટ કે દેશમાં લાગુ કરી શકાય. એક જિલ્લામાં પ્રોગ્રામ ચલાવવાનો ખર્ચ પણ ફિક્સ છે.',
    },
  ]),
  highlightsTitle: 'પ્રોગ્રામની ખાસ વાતો',
  outline: { title: 'ગાઇડબુકમાં તમને શું મળશે', show: 'બધા પ્રકરણો જુઓ', hide: 'પ્રકરણો છુપાવો', expandAll: 'બધું ખોલો', collapseAll: 'બધું બંધ કરો' },
  highlights: [
    'કેન્સર નિષ્ણાતોએ તૈયાર કરેલો, એટલે માહિતી ભરોસાપાત્ર છે',
    'ઘણી સ્થાનિક ભાષાઓ, બધા માટે સમજવામાં સરળ',
    'જાતે શીખો, પોતાની મદદ કરો: સરળ અને ક્રમબદ્ધ માહિતી',
    'કેન્સર સપોર્ટના દરેક પાસા: સેલ્ફ-ટેસ્ટ, નિદાન, સર્જરી, રેડિયોથેરાપી, કીમોથેરાપી, રિહેબિલિટેશન અને પેલિએટિવ કેર (છેલ્લા સમયમાં સંભાળ)',
    'દરેક પ્રકારના કેન્સર માટે સપોર્ટ',
    'કેન્સર સંબંધિત ખાસ સમસ્યાઓ: આહાર, દુખાવો, ટ્રેકિયોસ્ટોમી, કોલોસ્ટોમી, લિમ્ફેડીમા, ભાવનાત્મક સ્વાસ્થ્ય અને ઘણું બધું',
    'સામાન્ય કેન્સરના ટ્રીટમેન્ટ પ્રોટોકોલની ઝાંખી',
    'સપોર્ટિવ કેરના દરેક પાસા પર 100થી વધુ મુદ્દા, દરેક મુદ્દા માટે લખાણ, ચિત્રો અને વીડિયો',
    'દર અઠવાડિયે એજ્યુકેશન માટેના મોબાઇલ મેસેજ',
    'રોજના ઉપયોગ માટે PDF પુસ્તિકા, જે ડાઉનલોડ અને પ્રિન્ટ કરી શકાય',
  ],
  impactLabel: 'અમારી અસર',
  journeyTitle: 'તમારી સેલ્ફ-સપોર્ટ સફર શરૂ કરો',
  journeyText:
    'ફ્રી રજિસ્ટ્રેશન કરો, તમારી ભાષા પસંદ કરો અને કેન્સર સંભાળના દરેક પગલે સરળ ગાઇડન્સ સાથે તમારી ઝડપે શીખો.',
  registerCta: 'રજિસ્ટર કરો અને પોતાની મદદ કરો',
  videoLabel: 'પરિચય વિડિયો જુઓ',
  supportedByTitle: 'સહયોગી સંસ્થાઓ',
  supportedBy: SUPPORTED_BY,
};

export const HOME: Record<Lang, HomeCopy> = { gu, hi, en };
