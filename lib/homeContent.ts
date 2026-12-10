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
  impactLabel: string;
  journeyTitle: string;
  journeyText: string;
  registerCta: string;
  supportedByTitle: string;
  supportedBy: string[];
}

const HELPLINE = { number: '+91 9099902211', tel: '+919099902211' };
const SUPPORTED_BY = ['Harikrushna Cancer Foundation, Mehsana', 'Shashwat Oncocare LLP', 'Trivedi Oncodigital LLP'];
const STAT_VALUES = ['8', '65,000+', '10,000+', '1,00,000+', '3', '10+'];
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
  supportedByTitle: 'Supported by',
  supportedBy: SUPPORTED_BY,
};

// Hindi and Gujarati drafts: need review by a native speaker before relying on them.
const hi: HomeCopy = {
  eyebrow: SITE_NAME,
  title: 'कैंसर देखभाल की कमियों को दूर करने के लिए क्षमता निर्माण कार्यक्रम',
  tagline: 'सबके लिए शिक्षा और सहयोग - कहीं भी!',
  helpline: { label: 'कैंसर हेल्पलाइन', ...HELPLINE },
  stats: stats([
    'वर्षों का अनुभव',
    'कैंसर रोगियों को सहयोग',
    'स्वास्थ्य कार्यकर्ताओं को शिक्षित किया',
    'सामान्य लोगों की जाँच',
    'जिलों ने अपनाया',
    'अस्पतालों को सहयोग',
  ]),
  audiencesTitle: 'किसे लाभ होगा?',
  audiencesLead: 'एक कार्यक्रम, सबके लिए रास्ता: खुद सीखें और खुद की मदद करें, या व्यक्तिगत सहायता पाएँ।',
  audiences: audiences([
    {
      title: 'कैंसर रोगी और उनके परिजन',
      program: 'रोगी शिक्षा और सहयोग',
      text: 'उपचार की यात्रा के हर व्यावहारिक पहलू को समझें और जीवन के लंबे, अनिश्चित और कठिन दौर में आत्मविश्वास के साथ खुद को सँभालें। ज़रूरतमंद रोगियों को हमारी हेल्पलाइन और साप्ताहिक टेली-सहयोग से व्यक्तिगत मदद भी मिलती है।',
    },
    {
      title: 'सामान्य व्यक्ति',
      program: 'जागरूकता और स्व-जाँच',
      text: 'कैंसर के सामान्य लक्षण जानें और अपने मोबाइल पर 10 मिनट की सरल स्व-जाँच से अपना जोखिम परखें।',
    },
    {
      title: 'प्राथमिक स्वास्थ्य कार्यकर्ता',
      program: 'निदान और सहायक देखभाल',
      text: 'तीन चरणबद्ध स्तर जो सामुदायिक कैंसर चिकित्सा में निपुण बनने में मदद करते हैं: रोकथाम, पहचान, उपचार में सहयोग, पुनर्वास और सहायक देखभाल। खुद सीखें या सेमिनार के ज़रिए सीखें, और प्रमाणपत्र पाएँ।',
    },
    {
      title: 'कैंसर विशेषज्ञ और कैंसर अस्पताल',
      program: 'रोगी संपर्क कार्यक्रम',
      text: 'अपने रोगियों के लिए व्यक्तिगत सहयोग कार्यक्रम शुरू करें और देखभाल बेहतर बनाएँ। हम आपके स्थानीय स्टाफ को प्रशिक्षण और सामग्री देते हैं। हमारे पास आपके रोगियों के डेटा की कोई पहुँच नहीं है: कार्यक्रम आपके अस्पताल में चलता है, और हम पीछे से सहयोग करते हैं।',
    },
    {
      title: 'सरकार और एनजीओ',
      program: 'जिला कैंसर नियंत्रण',
      text: 'एक संरचित, मॉड्यूलर जिला कार्यक्रम जो मौजूदा ढाँचे का उपयोग करता है, जिसकी लागत तय है और जो हज़ारों रोगियों तक पहुँच सकता है। इसे राज्य और राष्ट्रीय स्तर तक बढ़ाया जा सकता है और एक व्यापक कैंसर रजिस्ट्री बनाई जा सकती है।',
    },
  ]),
  highlightsTitle: 'कार्यक्रम की मुख्य बातें',
  highlights: [
    'कैंसर विशेषज्ञों द्वारा तैयार, इसलिए सामग्री प्रामाणिक है',
    'कई स्थानीय भाषाएँ, सबके लिए समझने में आसान',
    'खुद सीखें, खुद मदद करें: सरल और क्रमबद्ध जानकारी',
    'कैंसर सहयोग का हर पहलू: स्व-जाँच, निदान, सर्जरी, रेडियोथेरेपी, कीमोथेरेपी, पुनर्वास और उपशामक देखभाल (जीवन के अंतिम चरण की देखभाल)',
    'सभी प्रकार के कैंसर के लिए सहयोग',
    'कैंसर से जुड़ी विशेष समस्याएँ: आहार, दर्द, ट्रेकियोस्टोमी, कोलोस्टोमी, लिम्फेडेमा, भावनात्मक स्वास्थ्य और बहुत कुछ',
    'आम कैंसर के उपचार प्रोटोकॉल की जानकारी',
    'सहायक देखभाल के हर पहलू को समेटने वाले 100 से अधिक बिंदुओं में से हर एक के लिए पाठ, चित्र और वीडियो',
    'शिक्षा सामग्री के साथ साप्ताहिक एसएमएस',
    'रोज़मर्रा के उपयोग के लिए डाउनलोड और प्रिंट करने योग्य पीडीएफ पुस्तिका',
  ],
  impactLabel: 'हमारा प्रभाव',
  journeyTitle: 'अपनी आत्म-सहायता यात्रा शुरू करें',
  journeyText:
    'निःशुल्क पंजीकरण करें, अपनी भाषा चुनें और कैंसर देखभाल के हर कदम पर सरल मार्गदर्शन के साथ अपनी गति से सीखें।',
  registerCta: 'पंजीकरण करें और आत्म-सहायता पाएँ',
  supportedByTitle: 'सहयोगी संस्थाएँ',
  supportedBy: SUPPORTED_BY,
};

const gu: HomeCopy = {
  eyebrow: SITE_NAME,
  title: 'કેન્સર સારવારમાં રહેલી ખામીઓ દૂર કરવા ક્ષમતા નિર્માણ કાર્યક્રમ',
  tagline: 'બધા માટે શિક્ષણ અને સહાય - ગમે ત્યાં!',
  helpline: { label: 'કેન્સર હેલ્પલાઇન', ...HELPLINE },
  stats: stats([
    'વર્ષનો અનુભવ',
    'કેન્સર દર્દીઓને સહાય',
    'આરોગ્ય કાર્યકરોને શિક્ષિત કર્યા',
    'સામાન્ય લોકોની તપાસ',
    'જિલ્લાઓએ અપનાવ્યું',
    'હોસ્પિટલોને સહાય',
  ]),
  audiencesTitle: 'કોને લાભ થશે?',
  audiencesLead: 'એક કાર્યક્રમ, બધા માટે માર્ગ: જાતે શીખો અને જાતે મદદ કરો, અથવા અંગત સહાય મેળવો.',
  audiences: audiences([
    {
      title: 'કેન્સરના દર્દીઓ અને તેમના સગાં',
      program: 'દર્દી શિક્ષણ અને સહાય',
      text: 'સારવારની સફરના દરેક વ્યવહારુ પાસાને સમજો અને જીવનના લાંબા, અનિશ્ચિત અને કપરા તબક્કામાં વિશ્વાસ સાથે પોતાને સંભાળો. જરૂરિયાતમંદ દર્દીઓને અમારી હેલ્પલાઇન અને સાપ્તાહિક ટેલી-સહાય દ્વારા અંગત મદદ પણ મળે છે.',
    },
    {
      title: 'સામાન્ય વ્યક્તિ',
      program: 'જાગૃતિ અને સ્વ-તપાસ',
      text: 'કેન્સરના સામાન્ય ચિહ્નો જાણો અને તમારા મોબાઇલ પર 10 મિનિટની સરળ સ્વ-તપાસથી તમારું જોખમ ચકાસો.',
    },
    {
      title: 'પ્રાથમિક આરોગ્ય કાર્યકર',
      program: 'નિદાન અને સહાયક સંભાળ',
      text: 'ત્રણ તબક્કાવાર સ્તર જે સામુદાયિક કેન્સર સારવારમાં નિપુણ બનવામાં મદદ કરે છે: નિવારણ, ઓળખ, સારવારમાં સહાય, પુનર્વસન અને સહાયક સંભાળ. જાતે શીખો અથવા સેમિનાર દ્વારા શીખો, અને પ્રમાણપત્ર મેળવો.',
    },
    {
      title: 'કેન્સર નિષ્ણાતો અને કેન્સર હોસ્પિટલો',
      program: 'દર્દી જોડાણ કાર્યક્રમ',
      text: 'તમારા દર્દીઓ માટે અંગત સહાય કાર્યક્રમ શરૂ કરો અને સંભાળ સુધારો. અમે તમારા સ્થાનિક સ્ટાફને તાલીમ અને સામગ્રી આપીએ છીએ. અમારી પાસે તમારા દર્દીઓના ડેટાની કોઈ પહોંચ નથી: કાર્યક્રમ તમારી હોસ્પિટલમાં ચાલે છે, અને અમે પાછળથી સહાય કરીએ છીએ.',
    },
    {
      title: 'સરકાર અને એનજીઓ',
      program: 'જિલ્લા કેન્સર નિયંત્રણ',
      text: 'એક માળખાગત, મોડ્યુલર જિલ્લા કાર્યક્રમ જે હાલના માળખાનો ઉપયોગ કરે છે, જેનો ખર્ચ નિશ્ચિત છે અને જે હજારો દર્દીઓ સુધી પહોંચી શકે છે. તેને રાજ્ય અને રાષ્ટ્રીય સ્તર સુધી વિસ્તારી શકાય છે અને સર્વગ્રાહી કેન્સર રજિસ્ટ્રી બનાવી શકાય છે.',
    },
  ]),
  highlightsTitle: 'કાર્યક્રમની મુખ્ય બાબતો',
  highlights: [
    'કેન્સર નિષ્ણાતો દ્વારા તૈયાર, તેથી સામગ્રી વિશ્વસનીય છે',
    'ઘણી સ્થાનિક ભાષાઓ, બધા માટે સમજવામાં સરળ',
    'જાતે શીખો, જાતે મદદ કરો: સરળ અને ક્રમબદ્ધ માહિતી',
    'કેન્સર સહાયના દરેક પાસા: સ્વ-તપાસ, નિદાન, સર્જરી, રેડિયોથેરાપી, કીમોથેરાપી, પુનર્વસન અને ઉપશામક સંભાળ (જીવનના અંતિમ તબક્કાની સંભાળ)',
    'કેન્સરના તમામ પ્રકારો માટે સહાય',
    'કેન્સર સંબંધિત ખાસ સમસ્યાઓ: આહાર, દુખાવો, ટ્રેકિયોસ્ટોમી, કોલોસ્ટોમી, લિમ્ફેડીમા, ભાવનાત્મક સ્વાસ્થ્ય અને ઘણું બધું',
    'સામાન્ય કેન્સરના સારવાર પ્રોટોકોલની ઝાંખી',
    'સહાયક સંભાળના દરેક પાસાને આવરી લેતા 100થી વધુ મુદ્દાઓમાંથી દરેક માટે લખાણ, ચિત્રો અને વીડિયો',
    'શિક્ષણ સામગ્રી સાથે સાપ્તાહિક એસએમએસ',
    'રોજિંદા ઉપયોગ માટે ડાઉનલોડ અને પ્રિન્ટ કરી શકાય તેવી પીડીએફ પુસ્તિકા',
  ],
  impactLabel: 'અમારી અસર',
  journeyTitle: 'તમારી સ્વ-સહાય સફર શરૂ કરો',
  journeyText:
    'મફત નોંધણી કરો, તમારી ભાષા પસંદ કરો અને કેન્સર સંભાળના દરેક પગલે સરળ માર્ગદર્શન સાથે તમારી ગતિએ શીખો.',
  registerCta: 'નોંધણી કરો અને સ્વ-સહાય મેળવો',
  supportedByTitle: 'સહયોગી સંસ્થાઓ',
  supportedBy: SUPPORTED_BY,
};

export const HOME: Record<Lang, HomeCopy> = { gu, hi, en };
