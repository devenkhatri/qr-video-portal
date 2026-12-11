import type { Lang } from './languages';

/** Small UI vocabulary for the guidebook screens. Content itself comes from the Sheet. */
interface UiStrings {
  guidebook: string;
  chooseLanguage: string;
  chooseLanguageHint: string;
  chapters: string;
  chaptersHint: string;
  language: string;
  home: string;
  homepage: string;
  back: string;
  point: string;
  points: string;
  loading: string;
  backToChapters: string;
  chapterNotFound: string;
  noPoints: string;
  nextChapter: string;
  openChapter: string;
  startReading: string;
  inThisChapter: string;
  previousPoint: string;
  nextPoint: string;
  backToChapter: string;
  chapterComplete: string;
  hasVideo: string;
  hasImages: string;
  pointNotFound: string;
  pageNotFound: string;
  pageNotFoundText: string;
  progress: string;
  qrCode: string;
  welcomeSub: string;
  insideTitle: string;
  continueReading: string;
  continueHint: string;
  resume: string;
  completed: string;
  overallProgress: string;
  textSize: string;
  smaller: string;
  larger: string;
  disclaimer: string;
  adminLogin: string;
  enlarge: string;
  close: string;
  previousImage: string;
  nextImage: string;
  skipToContent: string;
  switchLanguage: string;
  allRead: string;
  testYourself: string;
  testHint: string;
  correctAnswer: string;
  wrongAnswer: string;
  tryAgain: string;
  yourScore: string;
  quizDone: string;
  quizScore: string;
}

export const STRINGS: Record<Lang, UiStrings> = {
  gu: {
    guidebook: 'માર્ગદર્શિકા',
    chooseLanguage: 'તમારી ભાષા પસંદ કરો',
    chooseLanguageHint: 'Choose your language · अपनी भाषा चुनें',
    chapters: 'પ્રકરણો',
    chaptersHint: 'વાંચવા માટે કોઈ પ્રકરણ પસંદ કરો',
    language: 'ભાષા',
    home: 'હોમ',
    homepage: 'હોમ પેજ',
    back: 'પાછા',
    point: 'મુદ્દો',
    points: 'મુદ્દા',
    loading: 'લોડ થઈ રહ્યું છે…',
    backToChapters: 'પ્રકરણો પર પાછા જાઓ',
    chapterNotFound: 'પ્રકરણ મળ્યું નથી',
    noPoints: 'આ પ્રકરણમાં હજી કોઈ માહિતી ઉમેરાઈ નથી.',
    nextChapter: 'આગળનું પ્રકરણ',
    openChapter: 'ખોલો',
    startReading: 'વાંચવાનું શરૂ કરો',
    inThisChapter: 'આ પ્રકરણમાં',
    previousPoint: 'પાછળનો મુદ્દો',
    nextPoint: 'આગળનો મુદ્દો',
    backToChapter: 'પ્રકરણ પર પાછા જાઓ',
    chapterComplete: 'તમે આ પ્રકરણ પૂરું કર્યું',
    hasVideo: 'વિડિયો',
    hasImages: 'ચિત્રો',
    pointNotFound: 'મુદ્દો મળ્યો નથી',
    pageNotFound: 'પેજ મળ્યું નથી',
    pageNotFoundText: 'લિંક જૂની હોઈ શકે છે અથવા સરનામું ખોટું લખાયું હોઈ શકે છે.',
    progress: 'પ્રગતિ',
    qrCode: 'QR કોડ',
    welcomeSub: 'કેન્સરની સંભાળ વિશે સરળ, વિશ્વસનીય માહિતી — તમારી પોતાની ભાષામાં.',
    insideTitle: 'અંદર શું છે',
    continueReading: 'તમે છેલ્લે અહીં હતા: આગળ વાંચો',
    continueHint: 'જ્યાંથી છોડ્યું હતું ત્યાંથી આગળ વધો',
    resume: 'ચાલુ રાખો',
    completed: 'પૂર્ણ',
    overallProgress: 'તમારી એકંદર પ્રગતિ',
    textSize: 'અક્ષરનું કદ',
    smaller: 'અક્ષર નાના કરો',
    larger: 'અક્ષર મોટા કરો',
    disclaimer: 'આ માહિતી સામાન્ય જાણકારી માટે છે અને ડૉક્ટરની સલાહનો વિકલ્પ નથી. તમારી સારવાર અંગેના નિર્ણયો માટે હંમેશા તમારા ડૉક્ટરની સલાહ લો.',
    adminLogin: 'એડમિન લોગિન',
    enlarge: 'મોટું કરવા દબાવો',
    close: 'બંધ કરો',
    previousImage: 'પાછલું ચિત્ર',
    nextImage: 'આગળનું ચિત્ર',
    skipToContent: 'મુખ્ય સામગ્રી પર જાઓ',
    switchLanguage: 'ભાષા બદલો',
    allRead: 'બધા મુદ્દા વાંચ્યા',
    testYourself: 'જાતે ચકાસો',
    testHint: 'તમે શું શીખ્યા તે ચકાસો. સાચો જવાબ પસંદ કરો.',
    correctAnswer: 'સાચો જવાબ!',
    wrongAnswer: 'ફરી પ્રયત્ન કરો',
    tryAgain: 'ફરીથી કરો',
    yourScore: 'તમારો સ્કોર',
    quizDone: 'પૂર્ણ',
    quizScore: 'ક્વિઝ સ્કોર',
  },
  hi: {
    guidebook: 'मार्गदर्शिका',
    chooseLanguage: 'अपनी भाषा चुनें',
    chooseLanguageHint: 'Choose your language · તમારી ભાષા પસંદ કરો',
    chapters: 'अध्याय',
    chaptersHint: 'पढ़ने के लिए कोई अध्याय चुनें',
    language: 'भाषा',
    home: 'होम',
    homepage: 'होम पेज',
    back: 'वापस',
    point: 'बिंदु',
    points: 'बिंदु',
    loading: 'लोड हो रहा है…',
    backToChapters: 'अध्यायों पर वापस जाएँ',
    chapterNotFound: 'अध्याय नहीं मिला',
    noPoints: 'इस अध्याय में अभी कोई जानकारी नहीं जोड़ी गई है।',
    nextChapter: 'अगला अध्याय',
    openChapter: 'खोलें',
    startReading: 'पढ़ना शुरू करें',
    inThisChapter: 'इस अध्याय में',
    previousPoint: 'पिछला बिंदु',
    nextPoint: 'अगला बिंदु',
    backToChapter: 'अध्याय पर वापस जाएँ',
    chapterComplete: 'आपने यह अध्याय पूरा कर लिया',
    hasVideo: 'वीडियो',
    hasImages: 'चित्र',
    pointNotFound: 'बिंदु नहीं मिला',
    pageNotFound: 'पेज नहीं मिला',
    pageNotFoundText: 'हो सकता है कि लिंक पुराना हो या पता गलत लिखा गया हो।',
    progress: 'प्रगति',
    qrCode: 'QR कोड',
    welcomeSub: 'कैंसर की देखभाल के बारे में सरल, भरोसेमंद जानकारी — आपकी अपनी भाषा में।',
    insideTitle: 'अंदर क्या है',
    continueReading: 'आप आखिरी बार यहाँ थे: आगे पढ़ें',
    continueHint: 'जहाँ छोड़ा था, वहीं से आगे बढ़ें',
    resume: 'जारी रखें',
    completed: 'पूरा',
    overallProgress: 'आपकी कुल प्रगति',
    textSize: 'अक्षर का आकार',
    smaller: 'अक्षर छोटे करें',
    larger: 'अक्षर बड़े करें',
    disclaimer: 'यह जानकारी सामान्य जागरूकता के लिए है और डॉक्टर की सलाह का विकल्प नहीं है। अपने इलाज से जुड़े निर्णयों के लिए हमेशा अपने डॉक्टर से परामर्श करें।',
    adminLogin: 'एडमिन लॉगिन',
    enlarge: 'बड़ा करने के लिए दबाएँ',
    close: 'बंद करें',
    previousImage: 'पिछला चित्र',
    nextImage: 'अगला चित्र',
    skipToContent: 'मुख्य सामग्री पर जाएँ',
    switchLanguage: 'भाषा बदलें',
    allRead: 'सभी बिंदु पढ़ लिए',
    testYourself: 'खुद जाँचें',
    testHint: 'देखें कि आपने क्या सीखा। सही उत्तर चुनें।',
    correctAnswer: 'सही उत्तर!',
    wrongAnswer: 'फिर से कोशिश करें',
    tryAgain: 'दोबारा करें',
    yourScore: 'आपका स्कोर',
    quizDone: 'पूर्ण',
    quizScore: 'क्विज़ स्कोर',
  },
  en: {
    guidebook: 'Guidebook',
    chooseLanguage: 'Choose your language',
    chooseLanguageHint: 'તમારી ભાષા પસંદ કરો · अपनी भाषा चुनें',
    chapters: 'Chapters',
    chaptersHint: 'Pick a chapter to start reading',
    language: 'Language',
    home: 'Home',
    homepage: 'Homepage',
    back: 'Back',
    point: 'point',
    points: 'points',
    loading: 'Loading…',
    backToChapters: 'Back to chapters',
    chapterNotFound: 'Chapter not found',
    noPoints: 'No content has been added to this chapter yet.',
    nextChapter: 'Next chapter',
    openChapter: 'Open',
    startReading: 'Start reading',
    inThisChapter: 'In this chapter',
    previousPoint: 'Previous',
    nextPoint: 'Next',
    backToChapter: 'Back to chapter',
    chapterComplete: 'You have finished this chapter',
    hasVideo: 'Video',
    hasImages: 'Images',
    pointNotFound: 'Point not found',
    pageNotFound: 'Page not found',
    pageNotFoundText: 'The link may be old, or the address may be mistyped.',
    progress: 'Progress',
    qrCode: 'QR code',
    welcomeSub: 'Simple, trustworthy information about cancer care, in your own language.',
    insideTitle: "What's inside",
    continueReading: 'Continue your progress here',
    continueHint: 'Pick up where you left off',
    resume: 'Continue',
    completed: 'Done',
    overallProgress: 'Your overall progress',
    textSize: 'Text size',
    smaller: 'Make text smaller',
    larger: 'Make text larger',
    disclaimer: 'This information is for general awareness and is not a substitute for medical advice. Always speak to your doctor about decisions regarding your treatment.',
    adminLogin: 'Admin login',
    enlarge: 'Tap to enlarge',
    close: 'Close',
    previousImage: 'Previous image',
    nextImage: 'Next image',
    skipToContent: 'Skip to content',
    switchLanguage: 'Change language',
    allRead: 'You have read every point',
    testYourself: 'Test yourself',
    testHint: 'Check what you learned. Choose the right answer.',
    correctAnswer: 'Correct!',
    wrongAnswer: 'Not quite, try again',
    tryAgain: 'Try again',
    yourScore: 'Your score',
    quizDone: 'Done',
    quizScore: 'Quiz score',
  },
};
