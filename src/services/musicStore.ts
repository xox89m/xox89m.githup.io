/**
 * BitChord-Inspired Real-Time Music Store & Audio Engine
 * Features:
 * - Curated playlists + searchable discovery catalog
 * - Real-time Firebase Firestore sync for shared tracks & admin deletions
 * - Shuffle, Repeat (Off / All / One), Crossfade (0s / 3s / 6s), Up Next queue
 * - BitChord "Best Part" chorus jump timestamps & ambient artwork colors
 * - YouTube IFrame Player, direct audio URLs, and offline IndexedDB local files
 */

import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  writeBatch
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sanitizeDocId } from './onlineAuthService';

export interface LyricLine {
  time: number;
  text: string;
}

export type RepeatMode = 'off' | 'all' | 'one';
export type TrackCategory = 'thai' | 'indie' | 'lofi' | 'science' | 'audius' | 'custom';

export interface PlaylistItem {
  id: string;
  title: string;
  artist: string;
  type: 'youtube' | 'audio' | 'synth';
  src: string; // YouTube Video ID or Audio URL
  lyrics?: LyricLine[];
  duration?: number;
  isCustom?: boolean;
  isShared?: boolean;
  isLocalFile?: boolean;
  addedBy?: string;
  category?: TrackCategory;
  coverUrl?: string;
  accentColor?: string;
  bestPartSec?: number;
}

export const LYRICS_STARLOST: LyricLine[] = [
  { time: 0, text: 'ดนตรีเปิดเพลง...' },
  { time: 1.5, text: 'เคยได้ยินนิทานเรื่องหนึ่ง' },
  { time: 5.5, text: 'พูดถึงดวงดาวที่อยู่แสนไกล' },
  { time: 9.5, text: 'ว่าเราจะได้พบใคร' },
  { time: 12.0, text: 'สักคนที่ใจยังคิดถึง' },
  { time: 15.5, text: 'นานแล้วที่ไม่ได้เจอ' },
  { time: 19.5, text: 'เธอยังจำฉันได้หรือเปล่า' },
  { time: 23.5, text: 'ยังคงเป็นคนเดิม ยังงดงามอยู่เหมือนเดิม' },
  { time: 28.0, text: 'เหมือนวันเก่าไหม...' },
  { time: 30.5, text: 'ยังเปิดฟังเสียงเพลง' },
  { time: 33.5, text: 'เพลงเก่ายังร้องเอง' },
  { time: 37.0, text: 'และบางครั้งที่ฉันก็ยังมีน้ำตา...' },
  { time: 45.0, text: '[ท่อนฮุก]' },
  { time: 46.5, text: 'เพราะฉันไม่รู้ว่าเธออยู่ไหน' },
  { time: 50.0, text: 'ไม่รู้ว่าตอนนี้เป็นอย่างไร' },
  { time: 53.5, text: 'สักวันหนึ่งจะได้พบกันไหม' },
  { time: 56.5, text: 'เธอจะยิ้มให้ฉันอย่างเมื่อวาน...' },
  { time: 60.5, text: 'ก่อนที่ดาวเต็มฟ้าจะร่ำลาจากกันแสนไกล' },
  { time: 67.0, text: 'เรื่องที่ตรงนั้นมีอยู่จริงใช่ไหม' },
  { time: 70.5, text: 'ให้เธอหันมามองกันตรงนี้มันยังไกลตา...' },
  { time: 128.0, text: 'ข้อความที่เธอเคยส่งมา บางครั้งฉันไม่ได้ตอบไป' },
  { time: 135.0, text: 'เธออยู่รอใช่ไหม ขอโทษที่ทำให้ต้องรอ' },
  { time: 142.0, text: 'สิ่งของที่เธอเคยพร่ำบ่น ในครั้งที่ฉันทำหล่นหาย' },
  { time: 149.0, text: 'แต่ต่างคนตรงสุดท้าย วันนี้ฉันไม่มีทางค้นเจอ' },
  { time: 156.0, text: 'ยังเปิดฟังเสียงเพลง เพลงเก่ายังร้องเอง' },
  { time: 163.0, text: 'และทุกครั้งที่ฉันก็ยังมีน้ำตา...' },
  { time: 209.0, text: '[ท่อนฮุก 2]' },
  { time: 210.5, text: 'เพราะฉันไม่รู้ว่าเธออยู่ไหน ไม่รู้ว่าตอนนี้เป็นอย่างไร' },
  { time: 217.5, text: 'สักวันหนึ่งจะได้พบกันไหม เธอจะยิ้มให้ฉันอย่างเมื่อวาน' },
  { time: 225.0, text: 'ก่อนที่ดาวเต็มฟ้าจะร่ำลาจากกันแสนไกล' },
  { time: 231.5, text: 'เรื่องที่ตรงนั้นมีอยู่จริงใช่ไหม' },
  { time: 235.0, text: 'ให้เธอหันมามองกันตรงนี้มันยังไกลตา...' },
  { time: 243.0, text: 'ฉันไม่เคยจะเสียใจ ที่ได้บอกรักไป' },
  { time: 250.0, text: 'แต่บางครั้งฉันยังแอบเสียดาย ที่มันอาจดูน้อยไป' },
  { time: 256.5, text: 'หากในวันนั้นไม่มีเธอข้างกาย ฉันคงยืนไม่ไหว' },
  { time: 263.0, text: 'มาในวันนี้ไม่มีเธอข้างกาย เธอคงอยากเห็นฉันยืนให้ไหว...' },
  { time: 337.0, text: '[เสียงบรรยายบทสรุป]' },
  { time: 338.0, text: '"และเวลานั้นเอง... นักบินอวกาศหญิงก็รู้ว่า"' },
  { time: 344.0, text: '"ต่อให้ดาวบางดวงจะดับไป แต่แสงของมัน"' },
  { time: 350.0, text: '"ก็ยังเดินทางมาหาเธอเสมอ..."' },
  { time: 358.0, text: 'เพราะฉันไม่รู้ว่าเธออยู่ไหน...' }
];

export const LYRICS_PERFECT_GOODBYE: LyricLine[] = [
  { time: 0, text: 'ดนตรีเปิดเพลง...' },
  { time: 16.0, text: 'เคยคิดว่าคงไม่เลิกกันจริงจริง' },
  { time: 22.0, text: 'เคยหวังเวลาคงเยียวยาทุกสิ่ง' },
  { time: 28.0, text: 'เคยคิดว่าคงเหมือนเพลงที่ได้ยิน' },
  { time: 33.0, text: 'หากยังรัก เราคงวนมาอีกครา' },
  { time: 40.0, text: 'เปลี่ยนไปไม่เหมือนเก่า' },
  { time: 44.0, text: 'ครั้งนี้ถ้อยคำลา เจ็บปวดกว่าครั้งก่อน' },
  { time: 50.0, text: 'สายตาเธอฟ้องและฉันสัมผัสได้จากอ้อมกอด' },
  { time: 56.0, text: 'บอกฉันว่าต้องพอเท่านี้...' },
  { time: 63.0, text: '[ท่อนฮุก]' },
  { time: 64.0, text: 'ลาจากกันครั้งนี้ คงเป็นครั้งสุดท้าย' },
  { time: 71.0, text: 'เดินมาไกลเท่านี้ มันก็ดีแค่ไหน' },
  { time: 79.0, text: 'จากนี้ จะไม่มีข้อความส่งไปหาอีก' },
  { time: 87.0, text: 'จากนี้ เราต้องจากกันโดยสมบูรณ์...' },
  { time: 96.0, text: 'และในทุกค่ำคืนที่เราจะไม่ยืนข้างกัน' },
  { time: 102.0, text: 'และในทุกวันสำคัญ คงทำได้แค่คิดถึง' },
  { time: 108.0, text: 'เรื่องราวมากมายผ่าน คอยเตือนให้จำความฝัน' },
  { time: 114.0, text: 'หากวันนี้ต้องจากกัน ขอให้จากกันโดยสมบูรณ์' },
  { time: 132.0, text: 'จากกันด้วยรอยยิ้ม...' },
  { time: 140.0, text: '[ท่อนฮุก 2]' },
  { time: 141.0, text: 'ลาจากกันครั้งนี้ คงเป็นครั้งสุดท้าย' },
  { time: 148.0, text: 'เดินมาไกลเท่านี้ มันก็ดีแค่ไหน' },
  { time: 155.0, text: 'จากนี้ จะไม่มีข้อความส่งไปหาอีก' },
  { time: 163.0, text: 'จากนี้ เราต้องจากกันโดยสมบูรณ์' },
  { time: 188.0, text: 'เปลี่ยนไปไม่เหมือนเก่า' },
  { time: 193.0, text: 'ครั้งนี้ถ้อยคำลา เจ็บปวดกว่าครั้งก่อน...' },
  { time: 212.0, text: '[ท่อนฮุกสุดท้าย]' },
  { time: 213.0, text: 'ลาจากกันครั้งนี้ คงเป็นครั้งสุดท้าย' },
  { time: 220.0, text: 'เดินมาไกลเท่านี้ มันก็ดีแค่ไหน' },
  { time: 228.0, text: 'จากนี้ จะไม่มีข้อความส่งไปหาอีก' },
  { time: 235.0, text: 'จากนี้ เราต้องจากกันโดยสมบูรณ์' }
];

export const LYRICS_PHOTOGRAPH_PURPEECH: LyricLine[] = [
  { time: 0, text: 'ดนตรีเปิดเพลง...' },
  { time: 10.0, text: 'ฮู วา ฮ้า ฮา...' },
  { time: 20.0, text: 'เรื่องราวแห่งความรักครั้งหนึ่ง ที่เปื้อนด้วยรอยยิ้มและมีน้ำตาให้กับมัน' },
  { time: 33.0, text: 'หากเปรียบดั่งดวงดาวคงสวยงาม ประดับประดาด้วยเรื่องราวที่คิดถึง' },
  { time: 46.0, text: 'หากเปรียบดั่งฤดูกาลที่เหงาใจ เธอคือลมที่ฉันคิดถึงในหน้าร้อน' },
  { time: 58.0, text: 'ไออุ่นในทุกคราที่ฉันเคยได้วอนขอ ในวันที่ฝนพรำนั้นทำให้ฉันเปียกปอน' },
  { time: 70.0, text: '[ท่อนฮุก]' },
  { time: 71.0, text: 'ได้โปรดเถอะให้ฉันหนีไปจากตรงนี้ จากความทรงจำแสนดีที่ฉันยังคงเก็บเอาไว้' },
  { time: 83.0, text: 'ได้โปรดเถอะให้ฉันหายไปกับเวลา เพราะเธอยังอยู่ตรงนี้ที่เดิมไม่เคยลาจาก' },
  { time: 95.0, text: 'เป็นดอกไม้ที่งดงามผู้แสนพร่างพราว ที่ยังคอยอยู่ในดาวมืดดำที่ดูว่างเปล่า' },
  { time: 107.0, text: 'ยังมีฉันคอยดูแล ไม่เคยเลือนจางหาย...' },
  { time: 125.0, text: 'เรื่องราวแห่งความรักครั้งใด ที่ถูกซ่อนเก็บไว้แม้วันเวลาได้ผ่านมา' },
  { time: 138.0, text: 'ภาพถ่ายในวันวานถูกขีดเขียนด้วยปากกาฝัน ว่าจะมีกันและกันอยู่ตรงนี้ตลอดไป' },
  { time: 151.0, text: 'หากเปรียบดั่งฤดูกาลที่เปลี่ยนผัน เธอยังคงเป็นลมที่ฉันคิดถึงในหน้าร้อน' },
  { time: 163.0, text: 'ไออุ่นในทุกคราที่ฉันเคยได้วอนขอ และเธอเปรียบดั่งฝนพรำที่ทำให้ฉันเปียกปอน' },
  { time: 175.0, text: '[ท่อนฮุก 2]' },
  { time: 176.0, text: 'ได้โปรดเถอะให้ฉันหนีไปจากตรงนี้ ไปยังดินแดนแสนไกลที่ไม่มีเธออยู่ในนั้น' },
  { time: 188.0, text: 'ได้โปรดเถอะให้เธอหายไปกับเวลา เพราะเธอยังอยู่ตรงนี้ที่เดิมไม่เคยลาจาก' },
  { time: 200.0, text: 'เป็นดอกไม้ที่งดงามผู้แสนพร่างพราว ที่ยังคอยอยู่ในดาวมืดดำที่ดูว่างเปล่า' },
  { time: 212.0, text: 'ยังมีฉันคอยดูแล อยากพบเธออีกครั้ง...' },
  { time: 228.0, text: 'เพราะทุกความรักใดๆ ที่เคยมีกัน จะงดงามและตรึงติดใจ' },
  { time: 236.0, text: 'พร้อมทิ้งรอยน้ำตาความสุข ซ่อนเก็บไว้ผ่านเรื่องราวที่เราเคย' },
  { time: 246.0, text: 'โอบกอดกันเต้นรำใต้แสงดาว พราวซิบบอกรักกันด้วยเสียงเพลง' },
  { time: 257.0, text: 'บทกวีแห่งรักที่เราได้เขียนเอง ซ่อนเก็บไว้ให้เป็นดั่งวันวาน...' }
];

export const LYRICS_HALLEY_COMET: LyricLine[] = [
  { time: 0, text: 'ดนตรีเปิดเพลง...' },
  { time: 13.0, text: 'มีคนบอกไว้ถ้าเราได้ขอพร กับดวงดาวที่พาดผ่านฟ้าไกล' },
  { time: 26.0, text: 'คำอธิษฐานนั้นจะกลายเป็นจริง ไม่ว่ามันจะยากเย็นสักเท่าไร' },
  { time: 38.0, text: 'แต่ดาวดวงนั้นจะมาแค่หนึ่งครั้ง ในช่วงเวลาหนึ่งชีวิตคน' },
  { time: 51.0, text: 'เจ็ดสิบห้าปีถึงจะเวียนวน กลับมาให้เราได้มองเห็นมัน' },
  { time: 64.0, text: '[ท่อนฮุก]' },
  { time: 65.0, text: 'อยากขอให้เธอนั้นอยู่ตรงนี้ อยู่เคียงข้างกันในทุกนาที' },
  { time: 76.5, text: 'จนถึงวันที่ดาวหางฮัลเลย์ พาดผ่านฟ้าอีกครั้งในวันที่เราแก่ชรา' },
  { time: 89.0, text: 'มีลูกมีหลานนั่งล้อมรอบกาย มองดูท้องฟ้ายามค่ำคืนด้วยกัน' },
  { time: 101.5, text: 'ให้ความรักของเรายาวนาน ตราบจนชั่วนิรันดร์...' },
  { time: 114.0, text: 'หากในวันนั้นไม่มีเธอข้างกาย ดาวดวงไหนก็คงไม่มีความหมาย' },
  { time: 127.0, text: 'สิ่งที่สวยงามที่สุดในชีวิตฉัน คือการได้มีเธออยู่ร่วมทาง' },
  { time: 139.5, text: '[ท่อนฮุก 2]' },
  { time: 140.5, text: 'อยากขอให้เธอนั้นอยู่ตรงนี้ อยู่เคียงข้างกันในทุกนาที' },
  { time: 152.0, text: 'จนถึงวันที่ดาวหางฮัลเลย์ พาดผ่านฟ้าอีกครั้งในวันที่เราแก่ชรา' },
  { time: 164.5, text: 'มีลูกมีหลานนั่งล้อมรอบกาย มองดูท้องฟ้ายามค่ำคืนด้วยกัน' },
  { time: 177.0, text: 'ให้ความรักของเรายาวนาน ตราบจนชั่วนิรันดร์...' },
  { time: 202.0, text: 'ให้รักของเราเป็นดั่งดาวหาง ที่ส่องประกายข้ามกาลเวลา' },
  { time: 215.0, text: 'ตราบจนฟ้าดินสลาย...' }
];

const ACCENT_PALETTE = [
  '#e11d48',
  '#7c3aed',
  '#0284c7',
  '#d97706',
  '#059669',
  '#db2777',
  '#4f46e5',
  '#0d9488'
];

export function getTrackCoverUrl(track: Pick<PlaylistItem, 'type' | 'src' | 'coverUrl'>): string | null {
  if (track.coverUrl && track.coverUrl.startsWith('https://')) {
    return track.coverUrl;
  }
  if (track.type === 'youtube' && /^[a-zA-Z0-9_-]{11}$/.test(track.src)) {
    return `https://i.ytimg.com/vi/${track.src}/hqdefault.jpg`;
  }
  return null;
}

export function getTrackAccentColor(track: Pick<PlaylistItem, 'id' | 'accentColor'>): string {
  if (track.accentColor) return track.accentColor;
  let hash = 0;
  for (let i = 0; i < track.id.length; i++) {
    hash = (hash * 31 + track.id.charCodeAt(i)) >>> 0;
  }
  return ACCENT_PALETTE[hash % ACCENT_PALETTE.length];
}

export function isAdFreeTrack(track: PlaylistItem): boolean {
  return track.type === 'audio' || track.type === 'synth';
}

export function getTrackSourceLabel(track: PlaylistItem): string {
  if (track.type === 'audio') {
    if (track.category === 'audius' || track.src.includes('audius.co') || track.id.startsWith('audius_')) {
      return 'Audius · ไม่มีโฆษณา';
    }
    if (track.id.startsWith('converted_')) {
      return 'แปลงจากคลิป · ไม่มีโฆษณา';
    }
    if (track.isLocalFile) {
      return 'ไฟล์ในเครื่อง · ไม่มีโฆษณา';
    }
    return 'สตรีมเสียงตรง · ไม่มีโฆษณา';
  }
  if (track.type === 'youtube') {
    return 'YouTube Audio';
  }
  return 'เสียงในระบบ';
}

export const DEFAULT_PLAYLIST: PlaylistItem[] = [
  {
    id: 'halley_comet_fellow',
    title: "ดาวหางฮัลเลย์ (Halley's Comet)",
    artist: 'fellow fellow',
    type: 'youtube',
    src: 'WtcKJtwMD2E',
    duration: 254,
    lyrics: LYRICS_HALLEY_COMET,
    category: 'thai',
    accentColor: '#4f46e5',
    bestPartSec: 65
  },
  {
    id: 'ping_nont_tanont',
    title: 'พิง (เพลงประกอบละครกระเช้าสีดา)',
    artist: 'NONT TANONT',
    type: 'youtube',
    src: '-tCPuOIeSHo',
    duration: 260,
    category: 'thai',
    accentColor: '#d97706',
    bestPartSec: 72
  },
  {
    id: 'fade_jeff_satur',
    title: 'ลืมไปแล้วว่าลืมยังไง (Fade)',
    artist: 'Jeff Satur',
    type: 'youtube',
    src: '6f5sozKp0R0',
    duration: 236,
    category: 'thai',
    accentColor: '#e11d48',
    bestPartSec: 62
  },
  {
    id: 'lofi_chill_space_study',
    title: 'Cosmic Lofi Chill Beats (ดนตรีฟังสบาย)',
    artist: 'Lofi Science Lab',
    type: 'youtube',
    src: 'jfKfPfyJRdk',
    duration: 1800,
    category: 'lofi',
    accentColor: '#0284c7',
    bestPartSec: 120
  },
  {
    id: 'guncharlie_perfect_goodbye',
    title: 'จากกันโดยสมบูรณ์',
    artist: 'guncharlie',
    type: 'youtube',
    src: 'Jdzs-qcURQE',
    duration: 242,
    lyrics: LYRICS_PERFECT_GOODBYE,
    category: 'indie',
    accentColor: '#db2777',
    bestPartSec: 64
  },
  {
    id: 'purpeech_photograph',
    title: 'ภาพถ่ายวันวาน (1920)',
    artist: 'PURPEECH',
    type: 'youtube',
    src: 'p_ZH_oqoz7k',
    duration: 287,
    lyrics: LYRICS_PHOTOGRAPH_PURPEECH,
    category: 'indie',
    accentColor: '#7c3aed',
    bestPartSec: 71
  },
  {
    id: 'starlost_purpeech',
    title: 'ไม่มีวันไหนที่ไม่คิดถึง (starlost.)',
    artist: 'PURPEECH',
    type: 'youtube',
    src: 'AyfZesBO4Vk',
    duration: 388,
    lyrics: LYRICS_STARLOST,
    category: 'indie',
    accentColor: '#6366f1',
    bestPartSec: 46.5
  },
  {
    id: 'periodic_table_song',
    title: 'เพลงตารางธาตุ Periodic Table',
    artist: 'AsapSCIENCE (ซับไทย)',
    type: 'youtube',
    src: 'rz4Dd1I_fX0',
    duration: 180,
    category: 'science',
    accentColor: '#059669',
    bestPartSec: 45
  },
  {
    id: 'midnight_synthwave_beats',
    title: 'Midnight Quantum Synthwave',
    artist: 'Cyber Chem Ambient',
    type: 'youtube',
    src: '4xDzrJKXOOY',
    duration: 2400,
    category: 'lofi',
    accentColor: '#0d9488',
    bestPartSec: 180
  }
];

/**
 * Curated Searchable Discovery Catalog for instant in-app search & 1-tap add
 */
export const DISCOVER_CATALOG: PlaylistItem[] = [
  {
    id: 'cat_rain_three_man_down',
    title: 'ฝนตกไหม',
    artist: 'Three Man Down',
    type: 'youtube',
    src: 'l3a1l2m62vE',
    duration: 263,
    category: 'thai',
    accentColor: '#2563eb',
    bestPartSec: 68
  },
  {
    id: 'cat_fuen_three_man_down',
    title: 'ฝันถึงแฟนเก่า',
    artist: 'Three Man Down',
    type: 'youtube',
    src: 'nU6vP607f0E',
    duration: 256,
    category: 'thai',
    accentColor: '#7c3aed',
    bestPartSec: 64
  },
  {
    id: 'cat_paper_planes_badboy',
    title: 'ทรงอย่างแบด (Bad Boy)',
    artist: 'Paper Planes',
    type: 'youtube',
    src: 'Z08J1g04F30',
    duration: 235,
    category: 'thai',
    accentColor: '#dc2626',
    bestPartSec: 52
  },
  {
    id: 'cat_nont_melt',
    title: 'โต๊ะริม (Melt)',
    artist: 'NONT TANONT',
    type: 'youtube',
    src: 'm4w8fJ4pX2c',
    duration: 245,
    category: 'thai',
    accentColor: '#ea580c',
    bestPartSec: 58
  },
  {
    id: 'cat_bowkylion_draw_play',
    title: 'วาดไว้ (recall)',
    artist: 'BOWKYLION',
    type: 'youtube',
    src: 'Q8k7c1F5l1Y',
    duration: 274,
    category: 'thai',
    accentColor: '#be185d',
    bestPartSec: 70
  },
  {
    id: 'cat_tilly_birds_same_page',
    title: 'คิด(แต่ไม่)ถึง (Same Page?)',
    artist: 'Tilly Birds',
    type: 'youtube',
    src: 'dJ9uVVNWClk',
    duration: 272,
    category: 'indie',
    accentColor: '#0284c7',
    bestPartSec: 65
  },
  {
    id: 'cat_ink_waruntorn_delete',
    title: 'ลบไม่ได้ช่วยให้ลืม (Erase)',
    artist: 'INK WARUNTORN',
    type: 'youtube',
    src: 'rY5X0f1mQ2E',
    duration: 244,
    category: 'thai',
    accentColor: '#db2777',
    bestPartSec: 60
  },
  {
    id: 'cat_polycat_alright',
    title: 'พบกันใหม่ (So Long)',
    artist: 'POLYCAT',
    type: 'youtube',
    src: 'oW4z8E3zK4c',
    duration: 275,
    category: 'indie',
    accentColor: '#4f46e5',
    bestPartSec: 74
  },
  {
    id: 'cat_safeplanet_khamtob',
    title: 'คำตอบ (Answer)',
    artist: 'Safeplanet',
    type: 'youtube',
    src: 'h6F2N7B5m1A',
    duration: 248,
    category: 'indie',
    accentColor: '#0d9488',
    bestPartSec: 60
  },
  {
    id: 'cat_ghibli_piano_study',
    title: 'Studio Ghibli Relaxing Piano (อ่านหนังสือสบายๆ)',
    artist: 'Relaxing Piano Collection',
    type: 'youtube',
    src: 'HGl75kurxok',
    duration: 3600,
    category: 'lofi',
    accentColor: '#059669',
    bestPartSec: 90
  },
  {
    id: 'cat_rain_lofi_sleep',
    title: 'Rainy Night Lofi Hip Hop (โฟกัสท่องสูตร)',
    artist: 'Lofi Study Room',
    type: 'youtube',
    src: 'lTRiuFIWV54',
    duration: 3600,
    category: 'lofi',
    accentColor: '#1d4ed8',
    bestPartSec: 120
  },
  {
    id: 'cat_chemistry_rap_song',
    title: 'The Elements Song (เพลงจำชื่อธาตุ)',
    artist: 'Science Music',
    type: 'youtube',
    src: 'zGM-wSKFBpo',
    duration: 140,
    category: 'science',
    accentColor: '#16a34a',
    bestPartSec: 30
  }
];

export interface MusicState {
  playlist: PlaylistItem[];
  currentTrackIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  seekTarget: number | null;
  isShuffle: boolean;
  repeatMode: RepeatMode;
  crossfadeSec: 0 | 3 | 6;
  upNextIds: string[];
}

const STORAGE_CUSTOM_TRACKS = 'chem_custom_playlist_v2';
const STORAGE_CURRENT_TRACK_ID = 'chem_music_current_id';
const STORAGE_LOCAL_DELETED = 'chem_music_deleted_local_v1';
const MUSIC_TRACKS_COLLECTION = 'music_tracks';
const MUSIC_DELETED_COLLECTION = 'music_deleted';
const ADMIN_VERIFICATIONS_COLLECTION = 'admin_verifications';

class MusicStoreService {
  private defaultTracks: PlaylistItem[] = [...DEFAULT_PLAYLIST];
  private sharedTracks: PlaylistItem[] = [];
  private localTracks: PlaylistItem[] = [];
  private deletedIds: Set<string> = new Set();
  private firestoreInitialized = false;

  private state: MusicState = {
    playlist: [...DEFAULT_PLAYLIST],
    currentTrackIndex: 0,
    isPlaying: false,
    currentTime: 0,
    duration: 254,
    volume: 0.7,
    isMuted: false,
    seekTarget: null,
    isShuffle: false,
    repeatMode: 'all',
    crossfadeSec: 0,
    upNextIds: []
  };

  private listeners: Set<() => void> = new Set();

  constructor() {
    this.loadPersistedData();
    this.initFirestoreSync();
  }

  private rebuildPlaylist(preserveCurrentTrack = true) {
    const prevCurrentId = preserveCurrentTrack
      ? this.state.playlist[this.state.currentTrackIndex]?.id
      : undefined;

    const seen = new Set<string>();
    const combined: PlaylistItem[] = [];

    const pushUnique = (item: PlaylistItem) => {
      if (this.deletedIds.has(item.id) || seen.has(item.id)) return;
      seen.add(item.id);
      combined.push(item);
    };

    this.defaultTracks.forEach(pushUnique);
    this.sharedTracks.forEach(pushUnique);
    this.localTracks.forEach(pushUnique);

    this.state.playlist = combined;
    this.state.upNextIds = this.state.upNextIds.filter((id) => seen.has(id));

    if (combined.length === 0) {
      this.state.currentTrackIndex = 0;
      this.state.isPlaying = false;
      this.state.currentTime = 0;
      this.state.duration = 0;
      this.notify();
      return;
    }

    if (prevCurrentId) {
      const idx = combined.findIndex((t) => t.id === prevCurrentId);
      if (idx !== -1) {
        this.state.currentTrackIndex = idx;
      } else {
        this.state.currentTrackIndex = Math.min(this.state.currentTrackIndex, combined.length - 1);
        this.state.currentTime = 0;
        this.state.duration = combined[this.state.currentTrackIndex]?.duration || 240;
      }
    } else if (this.state.currentTrackIndex >= combined.length) {
      this.state.currentTrackIndex = 0;
    }

    this.notify();
  }

  private loadPersistedData() {
    if (typeof window === 'undefined') return;

    try {
      const localDelStr = localStorage.getItem(STORAGE_LOCAL_DELETED);
      if (localDelStr) {
        const parsed = JSON.parse(localDelStr);
        if (Array.isArray(parsed)) {
          parsed.forEach((id) => {
            if (typeof id === 'string') this.deletedIds.add(id);
          });
        }
      }

      const customStr = localStorage.getItem(STORAGE_CUSTOM_TRACKS);
      if (customStr) {
        const customTracks: PlaylistItem[] = JSON.parse(customStr);
        if (Array.isArray(customTracks)) {
          const defaultIds = new Set(DEFAULT_PLAYLIST.map((d) => d.id));
          this.localTracks = customTracks
            .filter(
              (t) =>
                !defaultIds.has(t.id) &&
                t.id !== 'lofi_chemistry_beats' &&
                !t.title.toLowerCase().includes('chemistry lofi')
            )
            .map((t) => {
              if (t.src && t.src.startsWith('blob:')) {
                return { ...t, src: '', isLocalFile: true, isCustom: true };
              }
              return { ...t, isCustom: true };
            });
        }
      }

      this.rebuildPlaylist(false);

      const savedTrackId = localStorage.getItem(STORAGE_CURRENT_TRACK_ID);
      if (savedTrackId && savedTrackId !== 'lofi_chemistry_beats') {
        const idx = this.state.playlist.findIndex((t) => t.id === savedTrackId);
        if (idx !== -1) {
          this.state.currentTrackIndex = idx;
          this.state.duration = this.state.playlist[idx].duration || 242;
        }
      } else if (this.state.playlist[0]) {
        this.state.duration = this.state.playlist[0].duration || 242;
      }

      const savedVol = localStorage.getItem('chem_music_volume');
      if (savedVol) {
        const parsedVol = parseFloat(savedVol);
        if (Number.isFinite(parsedVol)) this.state.volume = Math.max(0, Math.min(1, parsedVol));
      }
      const savedMute = localStorage.getItem('chem_music_muted');
      if (savedMute) {
        this.state.isMuted = savedMute === 'true';
      }
      const savedShuffle = localStorage.getItem('chem_music_shuffle');
      if (savedShuffle) {
        this.state.isShuffle = savedShuffle === 'true';
      }
      const savedRepeat = localStorage.getItem('chem_music_repeat');
      if (savedRepeat === 'off' || savedRepeat === 'all' || savedRepeat === 'one') {
        this.state.repeatMode = savedRepeat;
      }
      const savedCrossfade = localStorage.getItem('chem_music_crossfade');
      if (savedCrossfade === '0' || savedCrossfade === '3' || savedCrossfade === '6') {
        this.state.crossfadeSec = Number(savedCrossfade) as 0 | 3 | 6;
      }
    } catch (e) {
      console.warn('Failed to load persisted music store:', e);
    }
  }

  private initFirestoreSync() {
    if (typeof window === 'undefined' || this.firestoreInitialized) return;
    this.firestoreInitialized = true;

    try {
      const tracksQuery = query(collection(db, MUSIC_TRACKS_COLLECTION), limit(100));
      onSnapshot(
        tracksQuery,
        (snapshot) => {
          const cloudTracks: PlaylistItem[] = [];
          snapshot.forEach((docSnap) => {
            const d = docSnap.data();
            if (
              typeof d.id === 'string' &&
              typeof d.title === 'string' &&
              typeof d.artist === 'string' &&
              (d.type === 'youtube' || d.type === 'audio') &&
              typeof d.src === 'string'
            ) {
              cloudTracks.push({
                id: d.id,
                title: d.title,
                artist: d.artist,
                type: d.type,
                src: d.src,
                duration: typeof d.duration === 'number' ? d.duration : 240,
                addedBy: typeof d.addedBy === 'string' ? d.addedBy : 'ผู้เล่น',
                category: (d.category as TrackCategory) || 'custom',
                coverUrl: typeof d.coverUrl === 'string' ? d.coverUrl : undefined,
                bestPartSec: typeof d.bestPartSec === 'number' ? d.bestPartSec : undefined,
                isCustom: true,
                isShared: true
              });
            }
          });
          cloudTracks.sort((a, b) => a.id.localeCompare(b.id));
          this.sharedTracks = cloudTracks;
          // Remove any local duplicates already promoted to Firestore
          const cloudIds = new Set(cloudTracks.map((t) => t.id));
          this.localTracks = this.localTracks.filter((t) => !cloudIds.has(t.id) || t.isLocalFile);
          this.rebuildPlaylist(true);
        },
        (err) => {
          console.warn('music_tracks listener fallback:', err);
        }
      );

      const deletedQuery = query(collection(db, MUSIC_DELETED_COLLECTION), limit(100));
      onSnapshot(
        deletedQuery,
        (snapshot) => {
          const nextDeleted = new Set<string>();
          snapshot.forEach((docSnap) => {
            const d = docSnap.data();
            if (typeof d.trackId === 'string') {
              nextDeleted.add(d.trackId);
            } else {
              nextDeleted.add(docSnap.id);
            }
          });
          this.deletedIds = nextDeleted;
          try {
            localStorage.setItem(STORAGE_LOCAL_DELETED, JSON.stringify(Array.from(nextDeleted)));
          } catch {}
          this.rebuildPlaylist(true);
        },
        (err) => {
          console.warn('music_deleted listener fallback:', err);
        }
      );
    } catch (err) {
      console.warn('Firestore music sync initialization skipped:', err);
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify() {
    this.listeners.forEach((fn) => fn());
  }

  public getState(): MusicState {
    return this.state;
  }

  public getCurrentTrack(): PlaylistItem {
    return (
      this.state.playlist[this.state.currentTrackIndex] ||
      this.state.playlist[0] || {
        id: 'empty_placeholder',
        title: 'ยังไม่มีเพลงในเพลย์ลิสต์',
        artist: 'เพิ่มเพลงใหม่ได้เลย',
        type: 'synth',
        src: '',
        duration: 0
      }
    );
  }

  public setIsPlaying(playing: boolean) {
    if (this.state.playlist.length === 0) return;
    if (this.state.isPlaying !== playing) {
      this.state.isPlaying = playing;
      this.notify();
    }
  }

  public togglePlay() {
    if (this.state.playlist.length === 0) return;
    this.state.isPlaying = !this.state.isPlaying;
    this.notify();
  }

  public setProgress(currentTime: number, duration?: number) {
    this.state.currentTime = currentTime;
    if (duration && duration > 0 && duration !== this.state.duration) {
      this.state.duration = duration;
    }
    this.notify();
  }

  public seekTo(seconds: number) {
    const safeSec = Math.max(0, Math.min(seconds, Math.max(1, this.state.duration)));
    this.state.currentTime = safeSec;
    this.state.seekTarget = safeSec;
    this.notify();
  }

  public clearSeekTarget() {
    this.state.seekTarget = null;
  }

  public jumpToBestPart() {
    const track = this.getCurrentTrack();
    if (!track || track.id === 'empty_placeholder') return;
    const dur = this.state.duration || track.duration || 240;
    const target =
      typeof track.bestPartSec === 'number' && track.bestPartSec > 0 && track.bestPartSec < dur
        ? track.bestPartSec
        : Math.round(dur * 0.28);
    this.seekTo(target);
    if (!this.state.isPlaying) {
      this.state.isPlaying = true;
      this.notify();
    }
  }

  public setVolume(vol: number) {
    this.state.volume = Math.max(0, Math.min(1, vol));
    if (this.state.volume > 0 && this.state.isMuted) {
      this.state.isMuted = false;
    }
    try {
      localStorage.setItem('chem_music_volume', this.state.volume.toString());
      localStorage.setItem('chem_music_muted', this.state.isMuted.toString());
    } catch {}
    this.notify();
  }

  public toggleMute() {
    this.state.isMuted = !this.state.isMuted;
    try {
      localStorage.setItem('chem_music_muted', this.state.isMuted.toString());
    } catch {}
    this.notify();
  }

  public toggleShuffle() {
    this.state.isShuffle = !this.state.isShuffle;
    try {
      localStorage.setItem('chem_music_shuffle', this.state.isShuffle.toString());
    } catch {}
    this.notify();
  }

  public cycleRepeatMode() {
    const order: RepeatMode[] = ['all', 'one', 'off'];
    const idx = order.indexOf(this.state.repeatMode);
    this.state.repeatMode = order[(idx + 1) % order.length];
    try {
      localStorage.setItem('chem_music_repeat', this.state.repeatMode);
    } catch {}
    this.notify();
  }

  public cycleCrossfade() {
    const order: Array<0 | 3 | 6> = [0, 3, 6];
    const idx = order.indexOf(this.state.crossfadeSec);
    this.state.crossfadeSec = order[(idx + 1) % order.length];
    try {
      localStorage.setItem('chem_music_crossfade', String(this.state.crossfadeSec));
    } catch {}
    this.notify();
  }

  public addToUpNext(trackId: string) {
    if (!this.state.playlist.some((t) => t.id === trackId)) return;
    const filtered = this.state.upNextIds.filter((id) => id !== trackId);
    this.state.upNextIds = [trackId, ...filtered].slice(0, 20);
    this.notify();
  }

  public removeFromUpNext(trackId: string) {
    this.state.upNextIds = this.state.upNextIds.filter((id) => id !== trackId);
    this.notify();
  }

  public selectTrack(index: number) {
    if (index >= 0 && index < this.state.playlist.length) {
      this.state.currentTrackIndex = index;
      this.state.currentTime = 0;
      this.state.duration = this.state.playlist[index].duration || 240;
      this.state.isPlaying = true;
      try {
        localStorage.setItem(STORAGE_CURRENT_TRACK_ID, this.state.playlist[index].id);
      } catch {}
      this.notify();
    }
  }

  public selectTrackById(id: string) {
    const idx = this.state.playlist.findIndex((t) => t.id === id);
    if (idx !== -1) {
      this.selectTrack(idx);
    }
  }

  public nextTrack(fromAutoEnd = false) {
    const total = this.state.playlist.length;
    if (total === 0) return;

    if (fromAutoEnd && this.state.repeatMode === 'one') {
      this.seekTo(0);
      this.state.isPlaying = true;
      this.notify();
      return;
    }

    // Consume Up Next queue first
    while (this.state.upNextIds.length > 0) {
      const queuedId = this.state.upNextIds.shift()!;
      const qIdx = this.state.playlist.findIndex((t) => t.id === queuedId);
      if (qIdx !== -1) {
        this.selectTrack(qIdx);
        return;
      }
    }

    if (this.state.isShuffle && total > 1) {
      let nextIdx = this.state.currentTrackIndex;
      for (let attempt = 0; attempt < 6; attempt++) {
        const candidate = Math.floor(Math.random() * total);
        if (candidate !== this.state.currentTrackIndex) {
          nextIdx = candidate;
          break;
        }
      }
      this.selectTrack(nextIdx);
      return;
    }

    if (fromAutoEnd && this.state.repeatMode === 'off' && this.state.currentTrackIndex >= total - 1) {
      this.state.isPlaying = false;
      this.state.currentTime = 0;
      this.notify();
      return;
    }

    const nextIdx = (this.state.currentTrackIndex + 1) % total;
    this.selectTrack(nextIdx);
  }

  public prevTrack() {
    const total = this.state.playlist.length;
    if (total === 0) return;
    if (this.state.currentTime > 4) {
      this.seekTo(0);
      return;
    }
    const prevIdx = (this.state.currentTrackIndex - 1 + total) % total;
    this.selectTrack(prevIdx);
  }

  private persistLocalTracks() {
    try {
      const toSave = this.localTracks.map((t) =>
        t.src && t.src.startsWith('blob:') ? { ...t, src: '' } : t
      );
      localStorage.setItem(STORAGE_CUSTOM_TRACKS, JSON.stringify(toSave));
    } catch {}
  }

  public addCustomTrack(
    track: Omit<PlaylistItem, 'id' | 'isCustom'> & { id?: string },
    options?: { syncOnline?: boolean; addedBy?: string; autoPlay?: boolean }
  ): PlaylistItem {
    const safeId = sanitizeDocId(
      track.id || `track_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      `track_${Date.now()}`
    );
    const shouldSyncOnline =
      Boolean(options?.syncOnline) &&
      (track.type === 'youtube' || (track.type === 'audio' && /^https?:\/\//i.test(track.src)));

    const newTrack: PlaylistItem = {
      ...track,
      id: safeId,
      title: (track.title || 'เพลงใหม่').trim().slice(0, 140),
      artist: (track.artist || 'ผู้เล่น').trim().slice(0, 100),
      isCustom: true,
      isShared: shouldSyncOnline,
      isLocalFile: track.isLocalFile || (!shouldSyncOnline && track.type === 'audio'),
      addedBy: (options?.addedBy || track.addedBy || 'ผู้เล่น').trim().slice(0, 64),
      category: track.category || 'custom',
      duration: Math.max(1, Math.min(36000, Math.round(track.duration || 240)))
    };

    // Un-delete locally if re-adding a previously deleted ID
    this.deletedIds.delete(safeId);

    if (shouldSyncOnline) {
      const idx = this.sharedTracks.findIndex((t) => t.id === safeId);
      if (idx !== -1) {
        this.sharedTracks[idx] = { ...this.sharedTracks[idx], ...newTrack };
      } else {
        this.sharedTracks = [...this.sharedTracks, newTrack];
      }
      // Write to Firestore for real-time shared sync across devices
      const payload: Record<string, unknown> = {
        id: newTrack.id,
        title: newTrack.title,
        artist: newTrack.artist,
        type: newTrack.type,
        src: newTrack.src,
        duration: newTrack.duration || 240,
        addedBy: newTrack.addedBy || 'ผู้เล่น',
        category: newTrack.category || 'custom',
        createdAt: Date.now()
      };
      if (newTrack.coverUrl && newTrack.coverUrl.startsWith('https://')) {
        payload.coverUrl = newTrack.coverUrl.slice(0, 300);
      }
      if (typeof newTrack.bestPartSec === 'number' && newTrack.bestPartSec >= 0) {
        payload.bestPartSec = Math.round(newTrack.bestPartSec);
      }
      setDoc(doc(db, MUSIC_TRACKS_COLLECTION, newTrack.id), payload).catch((err) => {
        console.warn('Could not sync track to Firestore (kept locally):', err);
      });
    } else {
      const idx = this.localTracks.findIndex((t) => t.id === safeId);
      if (idx !== -1) {
        this.localTracks[idx] = { ...this.localTracks[idx], ...newTrack };
      } else {
        this.localTracks = [...this.localTracks, newTrack];
      }
      this.persistLocalTracks();
    }

    this.rebuildPlaylist(true);

    if (options?.autoPlay !== false) {
      this.selectTrackById(newTrack.id);
    }
    return newTrack;
  }

  public updateTrackSrc(id: string, newSrc: string) {
    const track = this.state.playlist.find((t) => t.id === id);
    if (track) {
      track.src = newSrc;
      const local = this.localTracks.find((t) => t.id === id);
      if (local) local.src = newSrc;
      this.notify();
    }
  }

  public removeCustomTrack(id: string) {
    const isCurrent = this.getCurrentTrack().id === id;
    this.localTracks = this.localTracks.filter((t) => t.id !== id);
    this.persistLocalTracks();
    this.rebuildPlaylist(!isCurrent);
    if (isCurrent && this.state.playlist.length > 0) {
      this.selectTrack(0);
    }
  }

  /**
   * Admin-only permanent track deletion (works on default curated songs, shared Firestore songs, and local files).
   */
  public async deleteTrackAsAdmin(
    trackId: string,
    adminProof: string | null
  ): Promise<{ ok: boolean; error?: string }> {
    const target = this.state.playlist.find((t) => t.id === trackId);
    if (!target) {
      return { ok: false, error: 'ไม่พบเพลงที่ต้องการลบ' };
    }

    // Local device-only file can be deleted directly
    if (target.isLocalFile && !target.isShared) {
      this.removeCustomTrack(trackId);
      return { ok: true };
    }

    if (!adminProof || !/^[a-f0-9]{64}$/.test(adminProof)) {
      return { ok: false, error: 'ต้องเข้าสู่ระบบบัญชีแอดมิน (XOX89m) ก่อนลบเพลง' };
    }

    const safeTrackId = sanitizeDocId(trackId);
    const isDefaultTrack = this.defaultTracks.some((t) => t.id === safeTrackId);
    const isSharedTrack = this.sharedTracks.some((t) => t.id === safeTrackId);

    try {
      const batch = writeBatch(db);
      const proofRef = doc(db, ADMIN_VERIFICATIONS_COLLECTION, safeTrackId);
      batch.set(proofRef, {
        proof: adminProof,
        targetId: safeTrackId,
        timestamp: Date.now()
      });

      if (isSharedTrack) {
        batch.delete(doc(db, MUSIC_TRACKS_COLLECTION, safeTrackId));
      }
      if (isDefaultTrack) {
        batch.set(doc(db, MUSIC_DELETED_COLLECTION, safeTrackId), {
          trackId: safeTrackId,
          deletedAt: Date.now()
        });
      }

      await batch.commit();

      // Update local state immediately
      this.deletedIds.add(safeTrackId);
      this.sharedTracks = this.sharedTracks.filter((t) => t.id !== safeTrackId);
      this.localTracks = this.localTracks.filter((t) => t.id !== safeTrackId);
      this.persistLocalTracks();
      try {
        localStorage.setItem(STORAGE_LOCAL_DELETED, JSON.stringify(Array.from(this.deletedIds)));
      } catch {}

      const wasCurrent = this.getCurrentTrack().id === safeTrackId;
      this.rebuildPlaylist(!wasCurrent);
      return { ok: true };
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `${MUSIC_TRACKS_COLLECTION}/${safeTrackId}`);
      } catch {
        // handled below
      }
      return { ok: false, error: 'ไม่สามารถลบเพลงบนระบบออนไลน์ได้ กรุณาลองใหม่อีกครั้ง' };
    }
  }

  /**
   * Helper to extract YouTube ID from standard URLs or direct 11-char IDs
   */
  public static extractYouTubeId(urlOrId: string): string | null {
    const trimmed = urlOrId.trim();
    if (!trimmed) return null;

    if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
      return trimmed;
    }

    const regex =
      /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/)|music\.youtube\.com\/watch\?v=)([\w-]{11})/;
    const match = trimmed.match(regex);
    if (match) return match[1];

    try {
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        const parsed = new URL(trimmed);
        const v = parsed.searchParams.get('v');
        if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      }
    } catch {}

    return null;
  }

  /**
   * Auto-fetch real YouTube title & channel via public YouTube oEmbed endpoint
   */
  public static async fetchYouTubeMetadata(
    videoId: string
  ): Promise<{ title?: string; artist?: string } | null> {
    if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
    try {
      const targetUrl = `https://www.youtube.com/watch?v=${videoId}`;
      const res = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(targetUrl)}&format=json`
      );
      if (!res.ok) return null;
      const data = await res.json();
      return {
        title: typeof data.title === 'string' ? data.title.trim().slice(0, 140) : undefined,
        artist: typeof data.author_name === 'string' ? data.author_name.trim().slice(0, 100) : undefined
      };
    } catch {
      return null;
    }
  }
}

export const musicStore = new MusicStoreService();
export { MusicStoreService };
