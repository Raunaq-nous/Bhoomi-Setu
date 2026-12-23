import type { Locale } from "@/lib/i18n";

export type CaseQuestionKey =
  | "documents"
  | "family"
  | "verification"
  | "survey-record"
  | "parcel-intelligence"
  | "official-records"
  | "earth-observation"
  | "next-action"
  | "timeline"
  | "review-packet";

type ShellCopy = {
  groups: [string, string, string, string];
  questions: Record<CaseQuestionKey, string>;
  packet: string;
  menu: string;
  theme: string;
  where: string;
  apart: string;
  together: string;
  agreeHere: string;
  sheets: string;
};

export const shellI18n: Record<Locale, ShellCopy> = {
  en: {
    groups: ["Where does it stand?", "What do the papers say?", "Do they agree?", "What do I do next?"],
    questions: {
      documents: "What does each paper say?",
      family: "Who is named in the records?",
      verification: "Do the papers agree?",
      "survey-record": "What did the survey write down?",
      "parcel-intelligence": "Does the map match the paper?",
      "official-records": "Is there a record to compare with?",
      "earth-observation": "Has the land around it changed?",
      "next-action": "What should I look at first?",
      timeline: "What has happened so far?",
      "review-packet": "What will I take with me?",
    },
    packet: "Review packet",
    menu: "Menu",
    theme: "Switch between light and dark",
    where: "Where does this case stand?",
    apart: "Pull the sheets apart",
    together: "Lay them together",
    agreeHere: "Violet is where both agree",
    sheets: "Two see-through sheets over a painted village. The historical sheet draws the plot at 1.20 acre and the survey sheet at 1.02 acre. Where they overlap the colour turns violet.",
  },
  hi: {
    groups: ["केस कहाँ पहुँचा है?", "कागज़ क्या कहते हैं?", "क्या वे मेल खाते हैं?", "अब मैं क्या करूँ?"],
    questions: {
      documents: "हर कागज़ में क्या लिखा है?",
      family: "रिकॉर्ड में किसके नाम हैं?",
      verification: "क्या कागज़ आपस में मेल खाते हैं?",
      "survey-record": "सर्वे में क्या लिखा गया?",
      "parcel-intelligence": "क्या नक्शा कागज़ से मेल खाता है?",
      "official-records": "क्या मिलान के लिए कोई रिकॉर्ड है?",
      "earth-observation": "क्या आसपास की ज़मीन बदली है?",
      "next-action": "पहले क्या देखूँ?",
      timeline: "अब तक क्या हुआ है?",
      "review-packet": "मैं साथ क्या ले जाऊँ?",
    },
    packet: "समीक्षा पैकेट",
    menu: "मेन्यू",
    theme: "हल्का या गहरा रंग चुनें",
    where: "यह केस कहाँ पहुँचा है?",
    apart: "पन्ने अलग करें",
    together: "पन्ने साथ रखें",
    agreeHere: "जहाँ दोनों मेल खाते हैं, रंग बैंगनी है",
    sheets: "चित्रित गाँव के ऊपर दो पारदर्शी पन्ने। पुराने रिकॉर्ड में प्लॉट 1.20 एकड़ और सर्वे में 1.02 एकड़ है। जहाँ दोनों मिलते हैं, रंग बैंगनी हो जाता है।",
  },
};
