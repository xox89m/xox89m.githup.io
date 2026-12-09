export interface AssessmentQuestion {
  id: string;
  order: number;
  elementSymbol: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

/**
 * Duration of active play (in seconds) before triggering the repeat Post-Test.
 * 10 minutes = 600 seconds.
 */
export const POST_TEST_DELAY_SECONDS = 600;

/**
 * Standardized 5-question Periodic Table Assessment.
 * The exact same 5 questions are used for both Pre-Test (before playing)
 * and Post-Test (after 10 minutes of play) so learning gains can be compared directly.
 */
export const ASSESSMENT_QUESTIONS: AssessmentQuestion[] = [
  {
    id: 'assess_q1_na',
    order: 1,
    elementSymbol: 'Na',
    question: 'สัญลักษณ์ธาตุ "Na" คือธาตุใดในตารางธาตุ?',
    options: [
      'โซเดียม (Sodium)',
      'ไนโตรเจน (Nitrogen)',
      'นีออน (Neon)',
      'นิกเกิล (Nickel)'
    ],
    correctIndex: 0,
    explanation: 'Na มาจากภาษาละติน Natrium ซึ่งเป็นสัญลักษณ์ของธาตุโซเดียม (เลขอะตอม 11, หมู่ 1)'
  },
  {
    id: 'assess_q2_k',
    order: 2,
    elementSymbol: 'K',
    question: 'ธาตุ "โพแทสเซียม" (Potassium) มีสัญลักษณ์ธาตุคือข้อใด?',
    options: ['P', 'Po', 'K', 'Pt'],
    correctIndex: 2,
    explanation: 'โพแทสเซียมใช้สัญลักษณ์ K ซึ่งมาจากภาษาละติน Kalium (เลขอะตอม 19, หมู่ 1)'
  },
  {
    id: 'assess_q3_o',
    order: 3,
    elementSymbol: 'O',
    question: 'ธาตุออกซิเจน (O) มีเลขอะตอม (Atomic Number) เท่าใด?',
    options: ['6', '7', '8', '16'],
    correctIndex: 2,
    explanation: 'ออกซิเจน (O) มีเลขอะตอม 8 อยู่หมู่ 16 คาบ 2 และเป็นแก๊สสำคัญต่อการหายใจของสิ่งมีชีวิต'
  },
  {
    id: 'assess_q4_he',
    order: 4,
    elementSymbol: 'He',
    question: 'ข้อใดคือธาตุในกลุ่มแก๊สมีตระกูล (หมู่ 18) ที่นิยมใช้บรรจุลูกโป่งให้ลอยได้?',
    options: [
      'ไฮโดรเจน (H)',
      'ฮีเลียม (He)',
      'ไนโตรเจน (N)',
      'คลอรีน (Cl)'
    ],
    correctIndex: 1,
    explanation: 'ฮีเลียม (He) เป็นแก๊สมีตระกูลหมู่ 18 ที่มีน้ำหนักเบาและไม่ติดไฟ จึงปลอดภัยสำหรับบรรจุลูกโป่ง'
  },
  {
    id: 'assess_q5_au',
    order: 5,
    elementSymbol: 'Au',
    question: 'สัญลักษณ์ธาตุของ "ทองคำ" (Gold) คือข้อใด?',
    options: ['Ag', 'Au', 'Gd', 'Cu'],
    correctIndex: 1,
    explanation: 'ทองคำใช้สัญลักษณ์ Au มาจากภาษาละติน Aurum (ส่วน Ag คือเงิน และ Cu คือทองแดง)'
  }
];
