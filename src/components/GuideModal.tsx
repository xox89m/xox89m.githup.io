import React, { useState } from 'react';
import { 
  BookOpen, 
  X, 
  Zap, 
  Grid3X3, 
  Link2, 
  Swords, 
  Compass, 
  Award, 
  Lightbulb, 
  Sparkles, 
  CheckCircle2, 
  Flame, 
  ChevronRight,
  ShieldCheck,
  Star,
  Brain,
  LayoutGrid,
  Atom,
  Trophy,
  Cloud,
  Crown,
  Medal,
  Layers
} from 'lucide-react';
import { soundManager } from '../utils/audio';

interface GuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAchievements?: () => void;
}

type GuideTab = 'intro' | 'modes' | 'achievements' | 'tips';

export const GuideModal: React.FC<GuideModalProps> = ({
  isOpen,
  onClose,
  onOpenAchievements
}) => {
  const [activeTab, setActiveTab] = useState<GuideTab>('intro');
  const [activeModeIndex, setActiveModeIndex] = useState<number>(0);

  if (!isOpen) return null;

  const playClick = () => soundManager.playClick();

  const handleClose = () => {
    playClick();
    try {
      localStorage.setItem('hasSeenPeriodicTableGuide', 'true');
    } catch {
      // ignore in strict environments
    }
    onClose();
  };

  const modes = [
    {
      id: 'quiz',
      title: 'โหมดตอบคำถามตารางธาตุ (Periodic Quiz)',
      icon: Brain,
      iconColor: 'text-amber-600 dark:text-amber-400',
      tag: 'ยอดนิยม & ล่าคะแนนสตรีค',
      tagColor: 'bg-amber-400 text-slate-950 border-slate-900',
      description: 'ทดสอบความจำและความแม่นยำเกี่ยวกับธาตุเคมี สัญลักษณ์ เลขอะตอม คาบ และหมู่ พร้อมระบบคูณคะแนนคอมโบไฟลุก',
      steps: [
        'อ่านโจทย์และเลือกคำตอบที่ถูกต้องจาก 4 ตัวเลือกก่อนหมดเวลา',
        'ตอบถูกเร็ว = ได้คะแนนโบนัสความเร็ว (Speed Bonus)',
        'ตอบถูกติดต่อกันจะสะสมคอมโบ (Combo Streak) ยิ่งคอมโบสูง ตัวคูณคะแนนยิ่งพุ่งสูงสุด x2.0!',
        'ไฮไลต์เด็ด: ตอบถูก 10 ข้อติดกันเพื่อปลดล็อกเหรียญตราในตำนาน "Combo Master"'
      ],
      proTip: 'หากไม่แน่ใจ ให้สังเกตหมู่และคาบ หรือคำบอกใบ้ภาษาไทยที่ปรากฏในโจทย์ จะช่วยตัดตัวเลือกที่ไม่ใช่ออกได้อย่างรวดเร็ว'
    },
    {
      id: 'grid',
      title: 'โหมดจัดวางธาตุลงในตาราง (Grid Placement)',
      icon: LayoutGrid,
      iconColor: 'text-emerald-600 dark:text-emerald-400',
      tag: 'จำพิกัดแม่นยำ',
      tagColor: 'bg-emerald-400 text-slate-950 border-slate-900',
      description: 'ฝึกความแม่นยำในการวางตำแหน่งธาตุลงในช่องตารางธาตุจริงตามพิกัดหมู่ (Group 1-18) และคาบ (Period 1-7)',
      steps: [
        'รับการ์ดธาตุเป้าหมาย เช่น H, He, C, Na, Fe ฯลฯ',
        'วิเคราะห์ว่าธาตุนี้อยู่ในหมู่ใด (แนวตั้ง) และคาบใด (แนวนอน)',
        'แตะเลือกช่องพิกัดที่ถูกต้องบนตารางธาตุจำลอง',
        'วางธาตุสำเร็จ 3 ครั้งเพื่อรับเหรียญตรา "สถาปนิกตารางธาตุ"'
      ],
      proTip: 'จำโครงสร้างหลัก: คาบที่ 1 มีเพียง 2 ธาตุ (H อยู่ซ้ายสุด, He อยู่ขวาสุด) และหมู่ 18 คือแก๊สมีตระกูลที่อยู่ขอบขวาสุดเสมอ'
    },
    {
      id: 'match',
      title: 'โหมดจับคู่ธาตุ-คุณสมบัติ (Property Match)',
      icon: Link2,
      iconColor: 'text-blue-600 dark:text-cyan-400',
      tag: 'เคมีในชีวิตจริง',
      tagColor: 'bg-blue-400 text-slate-950 border-slate-900',
      description: 'เชื่อมโยงสัญลักษณ์เคมีกับคุณสมบัติทางกายภาพ ประโยชน์ใช้สอย และปรากฏการณ์ในชีวิตประจำวัน',
      steps: [
        'มองหาการจับคู่ระหว่าง "สัญลักษณ์ธาตุ" กับ "ข้อความคุณสมบัติ/การใช้งาน"',
        'แตะเลือกการ์ดธาตุ และแตะเลือกการ์ดคุณสมบัติที่ตรงกัน',
        'เช่น จับคู่ Fe กับ "โลหะแม่เหล็กสร้างอาคาร", He กับ "แก๊สบรรจุลูกโป่งลอยได้", Au กับ "ทองคำไม่เกิดสนิม"',
        'จับคู่สำเร็จเพื่อปลดล็อกเหรียญ "เซียนจับคู่คุณสมบัติ"'
      ],
      proTip: 'นึกถึงสิ่งของรอบตัว เช่น แบตเตอรี่รถยนต์ไฟฟ้า = Li (ลิเทียม), กระดูกและฟันแข็งแรง = Ca (แคลเซียม)'
    },
    {
      id: 'battle',
      title: 'โหมดประลองเรียลไทม์ (Real-time Battle 1v1)',
      icon: Swords,
      iconColor: 'text-rose-600 dark:text-rose-400',
      tag: 'PvP ดวลเดือดผู้เล่นจริง',
      tagColor: 'bg-rose-400 text-slate-950 border-slate-900',
      description: 'สังเวียนตอบคำถามชิงไหวพริบแบบสดๆ กับผู้เล่นจริงออนไลน์ทั่วประเทศ หรือสร้างห้องส่วนตัวชวนเพื่อนมาดวล',
      steps: [
        'เข้าสู่ห้องแบทเทิล ระบบจะสุ่มจับคู่ผู้เล่นจริงที่กำลังออนไลน์รอคิวอยู่ หรือสร้างรหัสห้องชวนเพื่อนได้ทันที',
        'แต่ละฝ่ายแข่งกันตอบคำถามตารางธาตุชุดเดียวกันแบบเรียลไทม์',
        'เมื่อคำถามปรากฏ ใครตอบถูกไวกว่าจะได้รับโบนัสความเร็วและแต้มคอมโบแซงคู่ต่อสู้',
        'เอาชนะการดวลเพื่อรับเหรียญ "ผู้ชนะศึกดวลเรียลไทม์" และชนะครบ 3 ครั้งเพื่อปลดล็อกเหรียญระดับตำนาน "แชมป์ดวลสด 3 สมัย"'
      ],
      proTip: 'ความเร็วในการแตะคำตอบมีความสำคัญมากในโหมดนี้ แต่ต้องระวังอย่ามั่ว เพราะถ้าตอบผิดจะเสียจังหวะให้คู่ต่อสู้โจมตีฟรี!'
    },
    {
      id: 'explorer',
      title: 'สารานุกรมตารางธาตุ (Periodic Explorer)',
      icon: BookOpen,
      iconColor: 'text-purple-600 dark:text-purple-400',
      tag: 'ขุมทรัพย์ความรู้',
      tagColor: 'bg-purple-400 text-slate-950 border-slate-900',
      description: 'ห้องสมุดธาตุเคมีแบบอินเทอร์แอคทีฟ 118 ธาตุ พร้อมเสียงสังเคราะห์เฉพาะประจำธาตุ และข้อมูลวิชาการครบถ้วน',
      steps: [
        'สืบค้นธาตุตามชื่อไทย, ชื่ออังกฤษ, สัญลักษณ์ หรือเลขอะตอม',
        'กรองตามกลุ่มธาตุ: โลหะแอลคาไล, ฮาโลเจน, แก๊สเฉื่อย, โลหะทรานซิชัน ฯลฯ',
        'แตะฟัง "คลื่นเสียงสังเคราะห์ประจำธาตุ (Synthesized Audio Wave)" ที่คำนวณจากเลขอะตอม',
        'เปิดอ่านข้อมูลครบ 10 ธาตุเพื่อปลดล็อกเหรียญ "นักท่องสารานุกรม"'
      ],
      proTip: 'ใช้โหมดนี้ทบทวนก่อนลงแข่งหรือดวลคำถาม จะช่วยให้จำข้อสอบและประยุกต์ใช้ในห้องเรียนเคมีจริงได้อย่างแม่นยำ'
    }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-sm animate-fade-in">
      <div 
        className="w-full max-w-2xl bg-white dark:bg-zinc-900 rounded-3xl border-3 border-slate-900 dark:border-zinc-700 shadow-[6px_6px_0px_#1e293b] dark:shadow-[6px_6px_0px_#000000] overflow-hidden flex flex-col max-h-[90vh] transition-colors"
        style={{ fontFamily: "'Mali', 'Sarabun', sans-serif" }}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 dark:from-zinc-800 dark:via-zinc-850 dark:to-zinc-800 p-4 border-b-2 border-slate-900 dark:border-zinc-700 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-2xl bg-slate-950 text-amber-300 flex items-center justify-center border-2 border-slate-900 shadow-sm">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-slate-950 dark:text-white flex items-center gap-1.5 leading-none">
                <span>คู่มือการเล่นเกมตารางธาตุ</span>
                <span className="text-[10px] bg-slate-950 text-amber-300 px-2 py-0.5 rounded-full font-bold">
                  ฉบับสมบูรณ์
                </span>
              </h2>
              <p className="text-xs text-slate-800 dark:text-slate-300 font-semibold mt-1">
                เรียนรู้เคมีแบบมันส์หยด ไต่แรงก์ ล่าสตรีค & สะสมเหรียญตรา
              </p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="h-9 w-9 rounded-xl bg-white dark:bg-zinc-900 hover:bg-slate-100 dark:hover:bg-zinc-800 border-2 border-slate-900 dark:border-zinc-700 text-slate-900 dark:text-white flex items-center justify-center transition active:scale-95 cursor-pointer shadow-xs"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b-2 border-slate-900 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-950 px-2 pt-2 gap-1 overflow-x-auto scrollbar-none">
          <button
            onClick={() => {
              playClick();
              setActiveTab('intro');
            }}
            className={`py-2 px-3 text-xs font-black rounded-t-xl transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'intro'
                ? 'bg-white dark:bg-zinc-900 border-2 border-b-0 border-slate-900 dark:border-zinc-700 text-slate-950 dark:text-amber-300 shadow-[-2px_-2px_0px_rgba(0,0,0,0.05)]'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>แนะนำเกม</span>
          </button>

          <button
            onClick={() => {
              playClick();
              setActiveTab('modes');
            }}
            className={`py-2 px-3 text-xs font-black rounded-t-xl transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'modes'
                ? 'bg-white dark:bg-zinc-900 border-2 border-b-0 border-slate-900 dark:border-zinc-700 text-slate-950 dark:text-amber-300'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            <span>วิธีเล่น 5 โหมด</span>
          </button>

          <button
            onClick={() => {
              playClick();
              setActiveTab('achievements');
            }}
            className={`py-2 px-3 text-xs font-black rounded-t-xl transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'achievements'
                ? 'bg-white dark:bg-zinc-900 border-2 border-b-0 border-slate-900 dark:border-zinc-700 text-slate-950 dark:text-amber-300'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Award className="h-3.5 w-3.5" />
            <span>ระบบความสำเร็จ</span>
          </button>

          <button
            onClick={() => {
              playClick();
              setActiveTab('tips');
            }}
            className={`py-2 px-3 text-xs font-black rounded-t-xl transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeTab === 'tips'
                ? 'bg-white dark:bg-zinc-900 border-2 border-b-0 border-slate-900 dark:border-zinc-700 text-slate-950 dark:text-amber-300'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Lightbulb className="h-3.5 w-3.5" />
            <span>เคล็ดลับพิชิตเกม</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-slate-800 dark:text-slate-200 text-xs sm:text-sm">
          {/* TAB 1: INTRO */}
          {activeTab === 'intro' && (
            <div className="space-y-4 animate-fade-in">
              <div className="bg-amber-50 dark:bg-amber-950/30 border-2 border-amber-300 dark:border-amber-700/60 rounded-2xl p-4">
                <h3 className="font-black text-amber-900 dark:text-amber-300 text-base mb-1.5 flex items-center gap-2">
                  <Atom className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>ยินดีต้อนรับสู่อาณาจักรเกมตารางธาตุ!</span>
                </h3>
                <p className="text-amber-950/80 dark:text-amber-100/90 leading-relaxed font-medium">
                  เกมนี้ถูกออกแบบมาเพื่อเปลี่ยนบทเรียนวิชาเคมีที่ดูซับซ้อนและน่าเบื่อ ให้กลายเป็นการผจญภัยที่เร้าใจ! 
                  ผู้เล่นจะได้ฝึกฝนการจดจำธาตุทั้ง 118 ชนิด พิกัดในตารางธาตุ คุณสมบัติเฉพาะตัว และการประยุกต์ใช้จริง 
                  ผ่านรูปแบบเกม 5 โหมดที่ตอบสนองไว มีซาวด์เอฟเฟกต์ SFX คลื่นความถี่สังเคราะห์เฉพาะประจำธาตุ และดนตรีประกอบห้องแล็บสุดคูล
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="border-2 border-slate-900 dark:border-zinc-800 rounded-2xl p-3.5 bg-slate-50 dark:bg-zinc-950 shadow-xs">
                  <div className="flex items-center gap-2 font-black text-slate-900 dark:text-white mb-1">
                    <Flame className="h-5 w-5 text-orange-500 shrink-0" />
                    <span>ระบบคะแนนสด & ตัวคูณ Combo</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 text-xs">
                    ยิ่งตอบถูกต่อเนื่อง ยิ่งได้คะแนนทวีคูณ พร้อมส่งคะแนนขึ้นกระดานคะแนนเรียลไทม์ (Real-time Leaderboard) สดทันที
                  </p>
                </div>

                <div className="border-2 border-slate-900 dark:border-zinc-800 rounded-2xl p-3.5 bg-slate-50 dark:bg-zinc-950 shadow-xs">
                  <div className="flex items-center gap-2 font-black text-slate-900 dark:text-white mb-1">
                    <Trophy className="h-5 w-5 text-amber-500 shrink-0" />
                    <span>ระบบเหรียญรางวัล (Achievements)</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 text-xs">
                    มีเหรียญรางวัลพิเศษรอให้ปลดล็อกถึง 4 ระดับ พร้อมโชว์บนหน้าโปรไฟล์และอวดเพื่อนได้ทันที
                  </p>
                </div>

                <div className="border-2 border-slate-900 dark:border-zinc-800 rounded-2xl p-3.5 bg-slate-50 dark:bg-zinc-950 shadow-xs">
                  <div className="flex items-center gap-2 font-black text-slate-900 dark:text-white mb-1">
                    <Swords className="h-5 w-5 text-rose-500 shrink-0" />
                    <span>ดวลสด 1v1 ผู้เล่นจริง</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 text-xs">
                    สุ่มเจอผู้เล่นจริงออนไลน์หรือสร้างรหัสห้องชวนเพื่อนมาวัดฝีมือ ชิงตำแหน่งเจ้าแห่งตารางธาตุ
                  </p>
                </div>

                <div className="border-2 border-slate-900 dark:border-zinc-800 rounded-2xl p-3.5 bg-slate-50 dark:bg-zinc-950 shadow-xs">
                  <div className="flex items-center gap-2 font-black text-slate-900 dark:text-white mb-1">
                    <Cloud className="h-5 w-5 text-sky-500 shrink-0" />
                    <span>Google Sign-In & Offline Support</span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 text-xs">
                    เข้าสู่ระบบด้วยบัญชี Google เพื่อซิงค์คะแนนและเหรียญตราข้ามเครื่อง หรือจะเล่นโหมดออฟไลน์เมื่อไม่มีเน็ตก็ได้
                  </p>
                </div>
              </div>

              <div className="text-center pt-2">
                <button
                  onClick={() => {
                    playClick();
                    setActiveTab('modes');
                  }}
                  className="inline-flex items-center gap-2 py-2.5 px-5 rounded-2xl bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-white dark:text-slate-950 font-black text-xs transition active:scale-95 shadow-[2px_2px_0px_#1e293b] cursor-pointer"
                >
                  <span>เริ่มศึกษาวิธีเล่น 5 โหมดกันเลย!</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: 5 MODES */}
          {activeTab === 'modes' && (
            <div className="space-y-4 animate-fade-in">
              {/* Mode Selector Buttons */}
              <div className="grid grid-cols-5 gap-1.5 p-1 bg-slate-100 dark:bg-zinc-950 rounded-2xl border-2 border-slate-900 dark:border-zinc-800">
                {modes.map((m, idx) => {
                  const ModeIcon = m.icon;
                  return (
                    <button
                      key={m.id}
                      onClick={() => {
                        playClick();
                        setActiveModeIndex(idx);
                      }}
                      className={`py-2 px-1 rounded-xl font-black text-xs flex flex-col items-center gap-1 transition cursor-pointer ${
                        activeModeIndex === idx
                          ? 'bg-amber-400 text-slate-950 border border-slate-900 shadow-xs font-black'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-white/50 dark:hover:bg-zinc-900'
                      }`}
                    >
                      <ModeIcon className={`h-4 w-4 ${activeModeIndex === idx ? 'text-slate-950' : m.iconColor}`} />
                      <span className="text-[10px] truncate max-w-full">
                        {idx + 1}. {m.id === 'quiz' ? 'ตอบคำถาม' : m.id === 'grid' ? 'วางธาตุ' : m.id === 'match' ? 'จับคู่' : m.id === 'battle' ? 'ดวล 1v1' : 'สารานุกรม'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Active Mode Card */}
              {(() => {
                const currentMode = modes[activeModeIndex];
                const CurrentModeIcon = currentMode.icon;
                return (
                  <div className="border-2 border-slate-900 dark:border-zinc-700 rounded-3xl p-4 sm:p-5 bg-white dark:bg-zinc-950 shadow-[4px_4px_0px_#1e293b] dark:shadow-[4px_4px_0px_#27272a] space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 border-slate-200 dark:border-zinc-800">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 dark:bg-zinc-900 border border-slate-900 dark:border-zinc-700 shrink-0">
                          <CurrentModeIcon className={`h-6 w-6 ${currentMode.iconColor}`} />
                        </span>
                        <div>
                          <h4 className="font-black text-base text-slate-900 dark:text-white">
                            {currentMode.title}
                          </h4>
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${currentMode.tagColor}`}>
                            {currentMode.tag}
                          </span>
                        </div>
                      </div>
                    </div>

                    <p className="text-slate-700 dark:text-slate-300 font-medium leading-relaxed">
                      {currentMode.description}
                    </p>

                    <div className="space-y-2">
                      <h5 className="font-black text-xs text-slate-900 dark:text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        <span>ขั้นตอนการเล่น:</span>
                      </h5>
                      <ul className="space-y-1.5 pl-1">
                        {currentMode.steps.map((step, sIdx) => (
                          <li key={sIdx} className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white dark:bg-amber-400 dark:text-slate-950 text-[10px] font-black mt-0.5">
                              {sIdx + 1}
                            </span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 rounded-2xl p-3 flex items-start gap-2.5">
                      <Lightbulb className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-black text-amber-900 dark:text-amber-300 text-xs block">
                          เคล็ดลับเฉพาะโหมดนี้ (Pro Tip):
                        </span>
                        <span className="text-amber-950/80 dark:text-amber-100/90 text-xs font-semibold">
                          {currentMode.proTip}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* TAB 3: ACHIEVEMENTS */}
          {activeTab === 'achievements' && (
            <div className="space-y-4 animate-fade-in">
              <div className="bg-gradient-to-r from-amber-500/10 via-yellow-500/10 to-amber-500/10 border-2 border-slate-900 dark:border-zinc-800 rounded-2xl p-4">
                <h3 className="font-black text-slate-900 dark:text-white text-base mb-1 flex items-center gap-2">
                  <Trophy className="h-5 w-5 text-amber-500 shrink-0" />
                  <span>ระบบเหรียญตราและระดับความหายาก</span>
                </h3>
                <p className="text-slate-600 dark:text-slate-300 text-xs font-medium">
                  เมื่อทำภารกิจหรือเป้าหมายสำคัญสำเร็จ ระบบจะมอบเหรียญรางวัลพร้อมแต้มโบนัสพิเศษเข้าสู่โปรไฟล์ของคุณทันที!
                </p>
              </div>

              {/* Rarity Tier Guide */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="border-2 border-slate-400 dark:border-slate-600 rounded-2xl p-2.5 bg-slate-50 dark:bg-zinc-900 text-center">
                  <Medal className="h-5 w-5 mx-auto text-slate-500 dark:text-slate-400" />
                  <div className="font-black text-xs text-slate-800 dark:text-slate-200 mt-1">Common</div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">ระดับทั่วไป (+50 แต้ม)</span>
                </div>

                <div className="border-2 border-blue-500 dark:border-blue-500 rounded-2xl p-2.5 bg-blue-50 dark:bg-blue-950/40 text-center">
                  <Medal className="h-5 w-5 mx-auto text-blue-500 dark:text-blue-400" />
                  <div className="font-black text-xs text-blue-700 dark:text-blue-300 mt-1">Rare</div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">ระดับหายาก (+100 แต้ม)</span>
                </div>

                <div className="border-2 border-purple-500 dark:border-purple-500 rounded-2xl p-2.5 bg-purple-50 dark:bg-purple-950/40 text-center">
                  <Medal className="h-5 w-5 mx-auto text-purple-500 dark:text-purple-400" />
                  <div className="font-black text-xs text-purple-700 dark:text-purple-300 mt-1">Epic</div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">ระดับมหากาพย์ (+150 แต้ม)</span>
                </div>

                <div className="border-2 border-amber-500 dark:border-amber-500 rounded-2xl p-2.5 bg-amber-50 dark:bg-amber-950/40 text-center">
                  <Crown className="h-5 w-5 mx-auto text-amber-500 dark:text-amber-400" />
                  <div className="font-black text-xs text-amber-700 dark:text-amber-300 mt-1">Legendary</div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">ระดับตำนาน (+200-250 แต้ม)</span>
                </div>
              </div>

              {/* Key Achievements Table */}
              <div className="border-2 border-slate-900 dark:border-zinc-800 rounded-2xl overflow-hidden bg-white dark:bg-zinc-950">
                <div className="bg-slate-100 dark:bg-zinc-900 p-2.5 border-b-2 border-slate-900 dark:border-zinc-800 font-black text-xs text-slate-900 dark:text-white flex items-center justify-between">
                  <span>เหรียญรางวัลเด่นที่น่าสะสม</span>
                  <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold">วิธีปลดล็อก</span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-zinc-800 text-xs">
                  <div className="p-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-100 dark:bg-purple-950 border border-purple-300 dark:border-purple-700">
                        <Zap className="h-5 w-5 text-purple-600 dark:text-purple-400" />
                      </span>
                      <div>
                        <div className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>Combo Master</span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-purple-200 dark:bg-purple-900 text-purple-900 dark:text-purple-200 font-bold">Epic</span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">ตอบถูก 10 ข้อติดกันในโหมดคำถามโดยไม่ผิดเลย</span>
                      </div>
                    </div>
                    <span className="font-black text-amber-600 dark:text-amber-400 shrink-0">+150 แต้ม</span>
                  </div>

                  <div className="p-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-950 border border-amber-300 dark:border-amber-700">
                        <Layers className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                      </span>
                      <div>
                        <div className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>Universal Chemist</span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-200 font-bold">Legendary</span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">เข้าเล่นครบทั้ง 5 โหมดการเรียนรู้ของเกม</span>
                      </div>
                    </div>
                    <span className="font-black text-amber-600 dark:text-amber-400 shrink-0">+200 แต้ม</span>
                  </div>

                  <div className="p-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-950 border border-amber-300 dark:border-amber-700">
                        <Crown className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                      </span>
                      <div>
                        <div className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>แชมป์ดวลสด 3 สมัย</span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-200 font-bold">Legendary</span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">เอาชนะผู้เล่นจริงในโหมดประลองเรียลไทม์ 1v1 ครบ 3 ครั้ง</span>
                      </div>
                    </div>
                    <span className="font-black text-amber-600 dark:text-amber-400 shrink-0">+250 แต้ม</span>
                  </div>

                  <div className="p-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 dark:bg-blue-950 border border-blue-300 dark:border-blue-700">
                        <LayoutGrid className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                      </span>
                      <div>
                        <div className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>สถาปนิกตารางธาตุ</span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-blue-200 dark:bg-blue-900 text-blue-900 dark:text-blue-200 font-bold">Rare</span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">จัดวางธาตุลงในตารางถูกต้องครบ 3 ครั้ง</span>
                      </div>
                    </div>
                    <span className="font-black text-amber-600 dark:text-amber-400 shrink-0">+100 แต้ม</span>
                  </div>

                  <div className="p-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-950 border border-amber-300 dark:border-amber-700">
                        <Star className="h-5 w-5 text-amber-500 fill-amber-400" />
                      </span>
                      <div>
                        <div className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>นักรีวิวเกมใจดี</span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-amber-200 dark:bg-amber-900 text-amber-900 dark:text-amber-200 font-bold">Rare</span>
                        </div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">ให้คะแนนดาวหรือเขียนรีวิวเพื่อพัฒนาเกม</span>
                      </div>
                    </div>
                    <span className="font-black text-amber-600 dark:text-amber-400 shrink-0">+100 แต้ม</span>
                  </div>
                </div>
              </div>

              {onOpenAchievements && (
                <div className="text-center pt-1">
                  <button
                    onClick={() => {
                      playClick();
                      onOpenAchievements();
                    }}
                    className="inline-flex items-center gap-2 py-2 px-4 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs border-2 border-slate-900 shadow-[2px_2px_0px_#1e293b] transition active:scale-95 cursor-pointer"
                  >
                    <Award className="h-4 w-4" />
                    <span>ไปที่หน้าต่างความสำเร็จของฉัน</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: TIPS */}
          {activeTab === 'tips' && (
            <div className="space-y-3.5 animate-fade-in">
              <div className="bg-gradient-to-r from-emerald-500/10 to-teal-500/10 border-2 border-slate-900 dark:border-zinc-800 rounded-2xl p-3.5">
                <h3 className="font-black text-slate-900 dark:text-white text-base mb-1 flex items-center gap-2">
                  <Lightbulb className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>5 เคล็ดลับทองคำในการจำธาตุและทำคะแนนสูงลิ่ว!</span>
                </h3>
                <p className="text-slate-600 dark:text-slate-300 text-xs">
                  เทคนิคเด็ดที่นักเรียนโอลิมปิกและเซียนเกมเคมีนิยมใช้
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="border-2 border-slate-900 dark:border-zinc-800 rounded-2xl p-3 bg-white dark:bg-zinc-950 shadow-xs">
                  <div className="font-black text-slate-900 dark:text-amber-300 text-xs mb-1 flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-lg bg-slate-900 text-white text-[10px] font-black">1</span>
                    <span>จำ 20 ธาตุแรกตามบทท่องยอดฮิต</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 pl-7 leading-relaxed">
                    H (ไฮโดรเจน) → He (ฮีเลียม) → Li (ลิเทียม) → Be (เบริลเลียม) → B (โบรอน) → C (คาร์บอน) → N (ไนโตรเจน) → O (ออกซิเจน) → F (ฟลูออรีน) → Ne (นีออน)... 
                    20 ธาตุแรกนี้จะออกบ่อยที่สุดในโหมดตอบคำถามและโหมดวางธาตุ!
                  </p>
                </div>

                <div className="border-2 border-slate-900 dark:border-zinc-800 rounded-2xl p-3 bg-white dark:bg-zinc-950 shadow-xs">
                  <div className="font-black text-slate-900 dark:text-amber-300 text-xs mb-1 flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-lg bg-slate-900 text-white text-[10px] font-black">2</span>
                    <span>เทคนิคการรักษาสตรีค (Streak Preservation)</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 pl-7 leading-relaxed">
                    อย่ารีบร้อนจนลน! แม้จะมีโบนัสความเร็ว แต่การตอบถูกช้ากว่าเดิม 1 วินาที ยังดีกว่าการตอบผิดแล้วตัวคูณ Combo ถูกรีเซ็ตกลับเป็น 1.0x 
                    ถ้าตั้งเป้าเหรียญ Combo Master 10 ข้อติด ให้เน้นความแน่นอนเป็นอันดับหนึ่ง
                  </p>
                </div>

                <div className="border-2 border-slate-900 dark:border-zinc-800 rounded-2xl p-3 bg-white dark:bg-zinc-950 shadow-xs">
                  <div className="font-black text-slate-900 dark:text-amber-300 text-xs mb-1 flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-lg bg-slate-900 text-white text-[10px] font-black">3</span>
                    <span>เชื่อมโยงสัญลักษณ์ภาษาละตินที่ชอบออกหลอก</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 pl-7 leading-relaxed">
                    ระวังธาตุที่สัญลักษณ์ไม่ตรงกับภาษาอังกฤษ เช่น <strong>Na</strong> (โซเดียม - Natrium), <strong>K</strong> (โพแทสเซียม - Kalium), 
                    <strong>Fe</strong> (เหล็ก - Ferrum), <strong>Cu</strong> (ทองแดง - Cuprum), <strong>Ag</strong> (เงิน - Argentum), 
                    <strong>Au</strong> (ทองคำ - Aurum), <strong>Pb</strong> (ตะกั่ว - Plumbum) จำพวกนี้ได้จะตอบถูกแบบติดจรวด!
                  </p>
                </div>

                <div className="border-2 border-slate-900 dark:border-zinc-800 rounded-2xl p-3 bg-white dark:bg-zinc-950 shadow-xs">
                  <div className="font-black text-slate-900 dark:text-amber-300 text-xs mb-1 flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-lg bg-slate-900 text-white text-[10px] font-black">4</span>
                    <span>จับคู่คุณสมบัติด้วยประโยชน์ในชีวิตจริง</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 pl-7 leading-relaxed">
                    ธาตุหมู่ 18 (He, Ne, Ar, Kr, Xe, Rn) เป็นแก๊สเฉื่อยไม่ชอบทำปฏิกิริยากับใคร นิยมใช้ทำป้ายไฟนีออนและบอลลูน, 
                    ธาตุหมู่ 17 (F, Cl, Br, I) เป็นฮาโลเจน เช่น คลอรีนใช้ฆ่าเชื้อในสระว่ายน้ำ, ไอโอดีนใช้ป้องกันโรคคอพอก
                  </p>
                </div>

                <div className="border-2 border-slate-900 dark:border-zinc-800 rounded-2xl p-3 bg-white dark:bg-zinc-950 shadow-xs">
                  <div className="font-black text-slate-900 dark:text-amber-300 text-xs mb-1 flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-lg bg-slate-900 text-white text-[10px] font-black">5</span>
                    <span>ใช้ประโยชน์จากเสียงดนตรีและโหมดกลางคืน</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 pl-7 leading-relaxed">
                    เปิดเพลงโปรดในเกม (PURPEECH - ไม่มีวันไหนที่ไม่คิดถึง) คลอเบาๆ ช่วยลดความตึงเครียด และสลับเป็นโหมดธีมมืด (Cyber Dark) เพื่อถนอมสายตาเวลาเล่นต่อเนื่องนานๆ
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-slate-100 dark:bg-zinc-950 p-3 sm:p-4 border-t-2 border-slate-900 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 font-bold">
            <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
            <span>เปิดอ่านซ้ำได้ตลอดเวลาที่ปุ่ม "คู่มือ" บนแถบเมนู</span>
          </div>
          <button
            onClick={handleClose}
            className="py-1.5 px-4 rounded-xl bg-slate-900 dark:bg-amber-400 hover:bg-slate-800 dark:hover:bg-amber-300 text-white dark:text-slate-950 font-black text-xs transition active:scale-95 cursor-pointer shadow-xs"
          >
            เข้าใจแล้ว พร้อมลุย!
          </button>
        </div>
      </div>
    </div>
  );
};
