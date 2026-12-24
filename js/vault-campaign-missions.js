// Player copy and deterministic role cards for the new vault.
import { CAMPAIGN, LEGACY_CAMPAIGN, SHORT_MISSIONS, ROLES, vaultPartners } from './vault-campaign-state.js';

const cards = [
  {
    id: 'floor', title: 'מפת התא', type: 'grid',
    instruction: 'בחרי תא אחד במפה. במסוף שמחזיק את ההנחיה שלך כתוב איך למצוא אותו.',
    hints: ['בקשו מהמסוף הרשום להקריא את מיקום התא בלי לראות את המסך שלכן.', 'מצאו קודם את השורה, ורק אז את המקום בתוך השורה.'],
    options: ['א1', 'א2', 'א3', 'ב1', 'ב2', 'ב3', 'ג1', 'ג2', 'ג3'],
    cases: [
      ['ב2', 'במפה שלך היעד נמצא בשורה האמצעית ובעמודה עם המספר האמצעי.'],
      ['א3', 'במפה שלך היעד נמצא בשורה העליונה ובעמודה שמספרה הכי גדול.'],
      ['ג1', 'במפה שלך היעד נמצא בשורה התחתונה ובעמודה שמספרה הכי קטן.'],
      ['ב3', 'במפה שלך היעד נמצא בשורה האמצעית ובעמודה שמספרה הכי גדול.'],
    ],
  },
  {
    id: 'gear', title: 'מחסן החירום', type: 'pick-two',
    instruction: 'בחרי שני פריטים בלבד. בקשי מהמסוף השכן לתאר לך את שני הפריטים שבתמונות שלו.',
    hints: ['בקשו מהמסוף השכן לתאר את מה שמופיע בשתי התמונות.', 'אם התמונה לא ברורה, קראו את שמות הפריטים במסוף שלכן ובדקו יחד איזה שם מתאים למה שתואר.'],
    options: [['light', 'פנס'], ['notes', 'מחברת'], ['gloves', 'כפפות מגן'], ['timer', 'שעון עצר'], ['tape', 'סרט סימון'], ['camera', 'מצלמה']],
    cases: [
      [['light', 'tape'], 'בחדר אין תאורה, ועלייך להאיר את הרצפה ולסמן קו שאסור לעבור.'],
      [['notes', 'timer'], 'מדדי כמה שניות נמשך הרעש, וכתבי אחר כך את התוצאה ביד.'],
      [['gloves', 'camera'], 'לבשי משהו שיגן על הידיים וצלמי את סידור החפצים בלי להזיז אותם.'],
      [['camera', 'notes'], 'תעדי בתמונה את מה שמופיע על הלוח ואז כתבי לעצמך הערות ביד.'],
    ],
  },
  {
    id: 'archive', title: 'ארכיון האירועים', type: 'order',
    instruction: 'הוסיפי את ארבעת האירועים לפי סדר. המסוף השני יודע מה קרה לפני מה.',
    hints: ['רשמו את שלושת זוגות האירועים שהשותפה מקריאה, עם חץ מהראשון לשני.', 'חפשו אירוע שלא מופיע אחרי אף אירוע אחר. התחילו ממנו ועקבו אחרי החצים.'],
    options: [['bell', 'נשמע צלצול'], ['door', 'נפתחה הדלת'], ['lamp', 'נדלקה מנורה'], ['note', 'נמצאה פתקית']],
    cases: [
      [['lamp', 'bell', 'note', 'door'], 'הפתקית נמצאה לפני פתיחת הדלת; הצלצול נשמע לפני מציאת הפתקית; המנורה נדלקה לפני הצלצול.'],
      [['door', 'lamp', 'bell', 'note'], 'המנורה נדלקה לפני הצלצול; הדלת נפתחה לפני הדלקת המנורה; הפתקית נמצאה אחרי הצלצול.'],
      [['note', 'door', 'bell', 'lamp'], 'הצלצול נשמע לפני הדלקת המנורה; הדלת נפתחה אחרי מציאת הפתקית ולפני הצלצול.'],
      [['bell', 'door', 'note', 'lamp'], 'הפתקית נמצאה אחרי פתיחת הדלת; המנורה נדלקה אחרי שכבר נמצאה הפתקית; הצלצול נשמע לפני שנפתחה הדלת.'],
    ],
  },
  {
    id: 'charge', title: 'תקציב הסוללות', type: 'budget',
    instruction: 'חלקי 12 יחידות בין האור לאוורור. הזזה של יחידה ממערכת אחת מעבירה אותה לשנייה.',
    hints: ['שאלו איזה הפרש בין המערכות צריך להישמר, ולאיזו מערכת דרוש יותר.', 'התחילו מחלוקה שווה. כל העברה של יחידה אחת משנה את ההפרש בשתיים.'],
    cases: [
      [8, 'למערכת האור דרושות ארבע יחידות יותר מלאוורור.'],
      [3, 'לאוורור דרושות שש יחידות יותר מלאור.'],
      [7, 'למערכת האור דרושות שתי יחידות יותר מלאוורור.'],
      [2, 'לאוורור דרושות שמונה יחידות יותר מלאור.'],
    ],
  },
  {
    id: 'courier', title: 'מסילת השליחים', type: 'path',
    instruction: 'השליחה מתחילה בתא ב2. בחרי שלוש תנועות במפה. בקרת השערים בטלפון אחר יודעת באילו נקודות חייבים לעבור.',
    hints: ['הקשיבו לשמות השערים לפי הסדר ורק אז התחילו להזיז את השליחה.', 'כל שער נמצא בצעד אחד מהקודם. בדקו על גבי המפה איזו תנועה מגיעה אליו.'],
    options: [['u', 'למעלה'], ['r', 'ימינה'], ['d', 'למטה'], ['l', 'שמאלה']],
    cases: [
      [['u', 'r', 'd'], 'המסלול עובר דרך שער א2, ממשיך לשער א3 ומסתיים בשער ב3.'],
      [['d', 'l', 'd'], 'המסלול עובר דרך שער ג2, ממשיך לשער ג1 ומסתיים בשער ד1.'],
      [['r', 'd', 'r'], 'המסלול עובר דרך שער ב3, ממשיך לשער ג3 ומסתיים בשער ג4.'],
      [['l', 'u', 'r'], 'המסלול עובר דרך שער ב1, ממשיך לשער א1 ומסתיים בשער א2.'],
    ],
  },
  {
    id: 'brief', title: 'חלון ההודעות', type: 'read-compare',
    instruction: 'פתחי והשווי ארבע הודעות. רק אחת עומדת בשתי הדרישות של הבקרה.',
    hints: ['בקשו מהבקרה להפריד בין תנאי המקום לתנאי הזמן.', 'עברו הודעה הודעה. אם פרט אחד לא מתאים, גם ההודעה כולה לא מתאימה.'],
    options: [['oak', 'תדרוך ליד עץ האלון, לפני הפסקת הצהריים.'], ['lab', 'תדרוך במעבדה, אחרי הפסקת הצהריים.'], ['yard', 'תדרוך בחצר, אחרי הפסקת הצהריים.'], ['hall', 'תדרוך במסדרון, לפני הפסקת הצהריים.']],
    cases: [
      ['oak', 'התדרוך חייב להתקיים בחוץ ולפני הפסקת הצהריים.'],
      ['lab', 'התדרוך חייב להתקיים בתוך הבניין ואחרי הפסקת הצהריים.'],
      ['yard', 'התדרוך חייב להתקיים בחוץ ואחרי הפסקת הצהריים.'],
      ['hall', 'התדרוך חייב להתקיים בתוך הבניין ולפני הפסקת הצהריים.'],
    ],
  },
  {
    id: 'ports', title: 'חיבורי המעבדה', type: 'match',
    instruction: 'חברי את חיישני האור, הקול והחום לשקעים 1–3. כל שקע מתאים לחיישן אחד בלבד.',
    hints: ['בקשו לזהות את החיישן שהשקע שלו ידוע בוודאות ושבצו אותו ראשון.', 'מתוך שני השקעים שנשארו, בדקו איזה מהם עומד בכלל השני. השקע הנותר משלים את החיבור.'],
    options: [['light', 'חיישן אור'], ['sound', 'חיישן קול'], ['heat', 'חיישן חום']],
    cases: [
      [['2', '3', '1'], 'חיישן החום נכנס לשקע 1. שקע הקול גבוה במספרו משקע האור.'],
      [['3', '1', '2'], 'חיישן האור נכנס לשקע 3. שקע הקול נמוך במספרו משקע החום.'],
      [['1', '2', '3'], 'חיישן האור נכנס לשקע 1. שקע החום גבוה במספרו משקע הקול.'],
      [['3', '2', '1'], 'חיישן הקול נכנס לשקע 2. שקע האור גבוה במספרו משקע החום.'],
    ],
  },
  {
    id: 'quality', title: 'בקרת איכות', type: 'classify',
    instruction: 'לכל דגימה בחרי ״עוברת״ או ״לא עוברת״. קבלי מהבקרה את כלל הבדיקה לפני שתתחילי.',
    hints: ['נסחו בקול את כלל המעבר במשפט אחד לפני שתבדקו את הדגימות.', 'בדקו כל דגימה בנפרד. אם הערך יושב בדיוק על הגבול, חזרו לניסוח של הכלל.'],
    options: [['a', 'דגימה ראשונה: 3 נקודות'], ['b', 'דגימה שנייה: 5 נקודות'], ['c', 'דגימה שלישית: 7 נקודות']],
    cases: [
      [['no', 'yes', 'yes'], 'עוברות דגימות שקיבלו לפחות 5 נקודות.'],
      [['yes', 'yes', 'no'], 'עוברות דגימות שקיבלו לכל היותר 5 נקודות.'],
      [['yes', 'no', 'yes'], 'עוברות דגימות שקיבלו פחות מ־4 או יותר מ־6 נקודות.'],
      [['no', 'yes', 'no'], 'עוברות דגימות שקיבלו יותר מ־3 ופחות מ־7 נקודות.'],
    ],
  },
  {
    id: 'handover', title: 'העברת המשמרת', type: 'shared-board',
    instruction: 'קחו משמרת פנויה אחת לכל מסוף. קבלי הנחיה מהמסוף השכן: איזה זוג שעות לא מתאים לך? כל שעה יכולה להישמר רק למסוף אחד.',
    hints: ['בקשו להקריא תחילה את השעות שאינן אפשריות לכן, ומחקו אותן מהבחירה.', 'אם משמרת נתפסה, הסתכלו שוב על הלוח המשותף ובחרו זמן פנוי שנותר מתאים.'],
    options: [],
    cases: [],
  },
];

export function missionFor(index, version = CAMPAIGN) { return cards[version === LEGACY_CAMPAIGN ? index : SHORT_MISSIONS[index]] ?? null; }

export function missionView(state) {
  const mission = missionFor(state.mission, state.version);
  if (mission?.type !== 'shared-board') return mission;
  // With N+2 slots and at most two forbidden choices for any device, N
  // devices can always fill the board even if they pick greedily.
  const options = Array.from({ length: state.group.length + 2 }, (_, i) => {
    const minutes = 8 * 60 + 30 * i;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  });
  return { ...mission, options };
}

export function configFor(state, role) {
  const mission = missionFor(state.mission, state.version);
  const i = ROLES.indexOf(role);
  if (!mission || i < 0 || !state.group.includes(role)) return null;
  if (mission.type === 'shared-board') {
    const { options } = missionView(state);
    const first = (state.seed + i) % options.length;
    const second = (first + 1 + i % 3) % options.length;
    return [options.filter((_, j) => j !== first && j !== second), `מסוף זה לא זמין בשעות ${options[first]} ו־${options[second]}.`];
  }
  const selectCase = index => (state.seed % mission.cases.length + index + Math.floor(index / 4) * (2 * (state.mission % 2))) % mission.cases.length;
  let caseIndex = selectCase(i);
  const first = selectCase(ROLES.indexOf(state.group[0]));
  if (role === state.group.at(-1) && caseIndex === first) {
    const previous = selectCase(ROLES.indexOf(state.group.at(-2)));
    caseIndex = mission.cases.findIndex((_, index) => index !== first && index !== previous);
  }
  return mission.cases[caseIndex];
}

export function roleBrief(state, role) {
  const links = vaultPartners(state.group, role);
  const mission = missionView(state);
  if (!links || !mission) return null;
  const clue = configFor(state, links.clueFor);
  const peerImages = mission.id === 'gear'
    ? clue[0].map(id => ({ id, label: mission.options.find(([key]) => key === id)[1] }))
    : null;
  return { ...links, mission, peerText: peerImages ? '' : (clue?.[1] ?? ''), peerImages };
}

export function checkMission(state, role, answer) {
  const mission = missionFor(state.mission, state.version);
  const expected = configFor(state, role)?.[0];
  if (expected === undefined || !mission) return false;
  if (mission.type === 'shared-board') {
    return typeof answer === 'string' && expected.includes(answer) && !Object.values(state.accepted).includes(answer) ? answer : false;
  }
  if (Array.isArray(expected)) {
    if (!Array.isArray(answer) || answer.length !== expected.length) return false;
    const equal = mission.type === 'pick-two'
      ? expected.every(value => answer.includes(value))
      : expected.every((value, i) => value === answer[i]);
    return equal;
  }
  return expected === answer;
}
