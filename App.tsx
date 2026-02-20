// @ts-nocheck
import { useState, useEffect, useRef, useCallback } from 'react';
import { I18nManager, Switch } from 'react-native';
import { SvgUri } from 'react-native-svg';
import { useFonts } from 'expo-font';
import { Cairo_400Regular, Cairo_600SemiBold, Cairo_700Bold } from '@expo-google-fonts/cairo';

import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Animated,
  Dimensions,
  StatusBar,
  Modal,
  Pressable,
  Image,
  ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import DateTimePicker from '@react-native-community/datetimepicker';

import { 
  Moon, 
  Sun, 
  Sunrise, 
  Sunset, 
  CloudMoon, 
  CloudSun,
  Star,
  BookOpen,
  Users,
  Clock,
  Heart,
  Trash2,
  Plus,
  Bell,
  Calendar,
  ChevronDown,
  Check,
  X,
  Sparkles,
} from 'lucide-react-native';

import {
  initDatabase,
  saveTaskStatus,
  loadTaskStatusForDate,
  saveDailySummary,
  loadDailySummary,
  savePrayerTimes,
  getPrayerTimesForDate,
  saveCustomCheckpoint,
  loadCustomCheckpoints,
  deleteCustomCheckpoint,
  saveCustomTask,
  loadCustomTasksForCheckpoint,
  deleteCustomTask,
} from './database';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const DARK = {
  bg: '#0A0E1A',
  surface: 'rgba(255,255,255,0.04)',
  border: 'rgba(255,255,255,0.08)',
  text: '#E8EAF0',
  textMuted: '#6B7280',
  textSecondary: '#9CA3AF',
  accent: '#7B6CF6',
  accentSoft: 'rgba(123,108,246,0.15)',
};

const LIGHT = {
  bg: '#F5F7FC',
  surface: 'rgba(255,255,255,0.85)',
  border: 'rgba(0,0,0,0.1)',
  text: '#1A1D2E',
  textMuted: '#9CA3AF',
  textSecondary: '#4B5563',
  accent: '#6357E8',
  accentSoft: 'rgba(99,87,232,0.15)',
  cardBg: '#FFFFFF',
  cardShadow: 'rgba(99,87,232,0.1)',
};

const RTL_TEXT = {
  textAlign: 'left' as const,
  writingDirection: 'ltr' as const,
};

const ARABIC_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

const HIJRI_MONTHS = [
  'محرم','صفر','ربيع الأول','ربيع الآخر',
  'جمادى الأولى','جمادى الآخرة','رجب','شعبان',
  'رمضان','شوال','ذو القعدة','ذو الحجة'
];

async function fetchPrayerTimesFromAPI(latitude: number, longitude: number) {
  const today = new Date();
  const date = `${today.getDate()}-${today.getMonth() + 1}-${today.getFullYear()}`;
  const response = await fetch(
    `https://api.aladhan.com/v1/timings/${date}?latitude=${latitude}&longitude=${longitude}&method=5`
  );
  const data = await response.json();
  const t = data.data.timings;
  return {
    fajr: t.Fajr,
    sunrise: t.Sunrise,
    dhuhr: t.Dhuhr,
    asr: t.Asr,
    maghrib: t.Maghrib,
    isha: t.Isha,
  };
}

async function fetchPrayerTimesForDate(date: Date, latitude: number, longitude: number) {
  const dateStr = `${date.getDate()}-${date.getMonth() + 1}-${date.getFullYear()}`;
  const response = await fetch(
    `https://api.aladhan.com/v1/timings/${dateStr}?latitude=${latitude}&longitude=${longitude}&method=5`
  );
  const data = await response.json();
  const t = data.data.timings;
  return {
    fajr: t.Fajr,
    sunrise: t.Sunrise,
    dhuhr: t.Dhuhr,
    asr: t.Asr,
    maghrib: t.Maghrib,
    isha: t.Isha,
  };
}
async function fetchHijriDate(date: Date) {
  const dateStr = `${String(date.getDate()).padStart(2,'0')}-${String(date.getMonth()+1).padStart(2,'0')}-${date.getFullYear()}`;
  const response = await fetch(`https://api.aladhan.com/v1/gToH/${dateStr}`);
  const data = await response.json();
  const h = data.data.hijri;
  return {
    day: parseInt(h.day),
    month: parseInt(h.month.number),
    year: parseInt(h.year),
    monthAr: h.month.ar,
  };
}
function calcPrayerTimes(_date: Date) {
  return {
    fajr: '04:30', sunrise: '06:00', dhuhr: '11:54',
    asr: '15:14', maghrib: '17:48', isha: '19:18',
  };
}

function calcLastThird(maghrib: string, fajrNext: string) {
  const toMin = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  };
  const toStr = (m: number) => {
    const h = Math.floor(m / 60) % 24;
    const mn = m % 60;
    return `${String(h).padStart(2, '0')}:${String(mn).padStart(2, '0')}`;
  };
  const mag = toMin(maghrib);
  const faj = toMin(fajrNext) + 24 * 60;
  const duration = faj - mag;
  const lastThirdStart = faj - Math.floor(duration / 3);
  return toStr(lastThirdStart % (24 * 60));
}

function buildDayStructure(times: ReturnType<typeof calcPrayerTimes>) {
  const lastThirdTime = calcLastThird(times.maghrib, times.fajr);
  return [
    {
      id: 'cp_fajr', type: 'checkpoint', name: 'الفجر', time: times.fajr,
      locked: true, color: '#7B6CF6', expanded: true, icon: 'moon',
      tasks: [
        { id: 't_fajr_sunnah', type: 'secondary_task', name: 'سنة الفجر (ركعتان)', done: false, points: 5, icon: 'book' },
        {
          id: 't_fajr_main', type: 'main_task', name: 'صلاة الفجر', done: false, points: 4, icon: 'pray',
          checklist: [
            { id: 'cl_fajr_jama3a', name: 'جماعة', done: false, points: 3, icon: 'users' },
            { id: 'cl_fajr_waqt', name: 'في الوقت', done: false, points: 3, icon: 'clock' },
            { id: 'cl_fajr_athkar', name: 'أذكار الصلاة', done: false, points: 2, icon: 'heart' },
          ],
        },
        { id: 't_fajr_quran', type: 'regular_task', name: 'قرآن الفجر', done: false, points: 5, icon: 'book' },
      ],
    },
    {
      id: 'cp_sunrise', type: 'checkpoint', name: 'الشروق', time: times.sunrise,
      locked: false, color: '#F4A261', expanded: true, icon: 'sunrise',
      tasks: [
        { id: 't_sabah', type: 'regular_task', name: 'أذكار الصباح', done: false, points: 5, icon: 'sun' },
        { id: 't_duha', type: 'secondary_task', name: 'صلاة الضحى', done: false, points: 5, icon: 'sun' },
      ],
    },
    {
      id: 'cp_dhuhr', type: 'checkpoint', name: 'الظهر', time: times.dhuhr,
      locked: true, color: '#48CAE4', expanded: true, icon: 'sun',
      tasks: [
        { id: 't_dhuhr_sunnah_before', type: 'secondary_task', name: 'سنة قبل الظهر (٤ ركعات)', done: false, points: 5, icon: 'book' },
        {
          id: 't_dhuhr_main', type: 'main_task', name: 'صلاة الظهر', done: false, points: 4, icon: 'pray',
          checklist: [
            { id: 'cl_dhuhr_jama3a', name: 'جماعة', done: false, points: 3, icon: 'users' },
            { id: 'cl_dhuhr_waqt', name: 'في الوقت', done: false, points: 3, icon: 'clock' },
            { id: 'cl_dhuhr_athkar', name: 'أذكار الصلاة', done: false, points: 2, icon: 'heart' },
          ],
        },
        { id: 't_dhuhr_sunnah_after', type: 'secondary_task', name: 'سنة بعد الظهر (ركعتان)', done: false, points: 5, icon: 'book' },
      ],
    },
    {
      id: 'cp_asr', type: 'checkpoint', name: 'العصر', time: times.asr,
      locked: true, color: '#90BE6D', expanded: true, icon: 'cloudsun',
      tasks: [
        {
          id: 't_asr_main', type: 'main_task', name: 'صلاة العصر', done: false, points: 4, icon: 'pray',
          checklist: [
            { id: 'cl_asr_jama3a', name: 'جماعة', done: false, points: 3, icon: 'users' },
            { id: 'cl_asr_waqt', name: 'في الوقت', done: false, points: 3, icon: 'clock' },
            { id: 'cl_asr_athkar', name: 'أذكار الصلاة', done: false, points: 2, icon: 'heart' },
          ],
        },
        { id: 't_masaa', type: 'regular_task', name: 'أذكار المساء', done: false, points: 5, icon: 'sun' },
      ],
    },
    {
      id: 'cp_maghrib', type: 'checkpoint', name: 'المغرب', time: times.maghrib,
      locked: true, color: '#F77F00', expanded: true, icon: 'sunset',
      tasks: [
        {
          id: 't_maghrib_main', type: 'main_task', name: 'صلاة المغرب', done: false, points: 4, icon: 'pray',
          checklist: [
            { id: 'cl_maghrib_jama3a', name: 'جماعة', done: false, points: 3, icon: 'users' },
            { id: 'cl_maghrib_waqt', name: 'في الوقت', done: false, points: 3, icon: 'clock' },
            { id: 'cl_maghrib_athkar', name: 'أذكار الصلاة', done: false, points: 2, icon: 'heart' },
          ],
        },
        { id: 't_maghrib_sunnah', type: 'secondary_task', name: 'سنة بعد المغرب (ركعتان)', done: false, points: 5, icon: 'book' },
      ],
    },
    {
      id: 'cp_isha', type: 'checkpoint', name: 'العشاء', time: times.isha,
      locked: true, color: '#9B5DE5', expanded: true, icon: 'cloudmoon',
      tasks: [
        {
          id: 't_isha_main', type: 'main_task', name: 'صلاة العشاء', done: false, points: 4, icon: 'pray',
          checklist: [
            { id: 'cl_isha_jama3a', name: 'جماعة', done: false, points: 3, icon: 'users' },
            { id: 'cl_isha_waqt', name: 'في الوقت', done: false, points: 3, icon: 'clock' },
            { id: 'cl_isha_athkar', name: 'أذكار الصلاة', done: false, points: 2, icon: 'heart' },
          ],
        },
        { id: 't_isha_sunnah', type: 'secondary_task', name: 'سنة بعد العشاء (ركعتان)', done: false, points: 5, icon: 'book' },
      ],
    },
    {
      id: 'cp_lastthird', type: 'checkpoint', name: 'الثلث الأخير من الليل', time: lastThirdTime,
      locked: false, color: '#7B6CF6', expanded: true, icon: 'star',
      tasks: [
        { id: 't_tahajjud', type: 'secondary_task', name: 'التهجد', done: false, points: 5, icon: 'moon' },
        { id: 't_istigfar', type: 'regular_task', name: 'الاستغفار بالأسحار', done: false, points: 5, icon: 'star' },
        { id: 't_suhoor', type: 'regular_task', name: 'السحور', done: false, points: 5, icon: 'moon' },
      ],
    },
  ];
}

function toHijri(date: Date) {
  const jd = Math.floor(date.getTime() / 86400000 + 2440587.5);
  const l = jd - 1948440 + 10632;
  const n = Math.floor((l - 1) / 10631);
  const ll = l - 10631 * n + 354;
  const j = Math.floor((10985 - ll) / 5316) * Math.floor((50 * ll) / 17719) + Math.floor(ll / 5670) * Math.floor((43 * ll) / 15238);
  const ll2 = ll - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) - Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29;
  const m = Math.floor((24 * ll2) / 709);
  const d = ll2 - Math.floor((709 * m) / 24);
  const y = n * 30 + j + 1;
  return { day: d, month: m, year: y };
}

// ─── Sub-components ───────────────────────────────────────────────────────────

const Checkbox = ({ done, onChange, size = 22, color = '#7B6CF6' }: { done: boolean; onChange: () => void; size?: number; color?: string }) => (
  <TouchableOpacity
    onPress={onChange}
    style={{
      width: size, height: size, borderRadius: size / 2,
      borderWidth: 2,
      borderColor: done ? color : 'rgba(255,255,255,0.2)',
      backgroundColor: done ? color : 'transparent',
      alignItems: 'center', justifyContent: 'center',
    }}>
    {done && <Check size={size * 0.6} color="#fff" strokeWidth={3} />}
  </TouchableOpacity>
);

const TaskRow = ({
  task, onToggle, onToggleChecklist, onDelete, theme, isUserCreated,
}: {
  task: any; onToggle: () => void; onToggleChecklist: (id: string) => void;
  onDelete: () => void; theme: string; isUserCreated?: boolean;
}) => {
  const [pressed, setPressed] = useState(false);
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const T = theme === 'dark' ? DARK : LIGHT;
  const typeColors: Record<string, string> = {
    main_task: '#7B6CF6', secondary_task: '#48CAE4', regular_task: '#90BE6D',
  };
  const color = task.color || typeColors[task.type] || '#7B6CF6';

  useEffect(() => {
    Animated.spring(scaleAnim, { toValue: pressed ? 0.97 : 1, useNativeDriver: true }).start();
  }, [pressed]);

  const getTaskIcon = () => {
    const iconMap: Record<string, any> = {
      'book': <BookOpen size={16} color={color} />,
      'users': <Users size={16} color={color} />,
      'clock': <Clock size={16} color={color} />,
      'heart': <Heart size={16} color={color} />,
      'pray': <Sparkles size={16} color={color} />,
      'sun': <Sun size={16} color={color} />,
      'moon': <Moon size={16} color={color} />,
      'star': <Star size={16} color={color} />,
    };
    return iconMap[task.icon] || <BookOpen size={16} color={color} />;
  };

  return (
    <View style={{ direction: 'rtl' }}>
      <TouchableOpacity onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)} activeOpacity={1}>
        <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
          <View style={{
            flexDirection: 'row-reverse', alignItems: 'center', gap: 10, padding: 8,
            backgroundColor: T.surface, borderRadius: 10, marginBottom: 4,
            borderWidth: 1, borderColor: T.border, opacity: task.done ? 0.6 : 1,
          }}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {getTaskIcon()}
              <Text style={[RTL_TEXT, {
                color: task.done ? T.textMuted : T.text, fontSize: 14, flex: 1,
                textDecorationLine: task.done ? 'line-through' : 'none',
                fontFamily: 'Cairo_400Regular',
              }]}>
                {task.name}
              </Text>
            </View>
            {isUserCreated && (
              <TouchableOpacity onPress={onDelete} style={{ padding: 2 }}>
                <X size={14} color="rgba(239,68,68,0.5)" />
              </TouchableOpacity>
            )}
            <Checkbox done={task.done} onChange={onToggle} color={color} />
          </View>
        </Animated.View>
      </TouchableOpacity>
      {task.checklist && task.done && (
        <View style={{ paddingRight: 28, marginBottom: 4 }}>
          {task.checklist.map((item: any) => (
            <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 5 }}>
              <Checkbox done={item.done} onChange={() => onToggleChecklist(item.id)} size={18} color="#48CAE4" />
              <Text style={[RTL_TEXT, { flex: 1, color: T.textSecondary, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>
                <Text style={{ color: T.textMuted, fontSize: 11, fontFamily: 'Cairo_400Regular' }}>({item.points} نقاط)</Text> {item.name}
              </Text>
              {item.icon === 'users' && <Users size={14} color="#48CAE4" />}
              {item.icon === 'clock' && <Clock size={14} color="#48CAE4" />}
              {item.icon === 'heart' && <Heart size={14} color="#48CAE4" />}
            </View>
          ))}
        </View>
      )}
    </View>
  );
};

const BottomSheet = ({
  visible, onClose, title, children, theme,
}: {
  visible: boolean; onClose: () => void; title: string; children: React.ReactNode; theme: string;
}) => {
  const T = theme === 'dark' ? DARK : LIGHT;
  const translateY = useRef(new Animated.Value(300)).current;

  useEffect(() => {
    Animated.timing(translateY, {
      toValue: visible ? 0 : 300, duration: 300, useNativeDriver: true,
    } as Animated.TimingAnimationConfig).start();
  }, [visible]);

  if (!visible) return null;

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Animated.View
          style={[styles.bottomSheet, { backgroundColor: theme === 'dark' ? '#13172A' : '#FFFFFF', transform: [{ translateY }] }]}
          onStartShouldSetResponder={() => true}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={[RTL_TEXT, styles.sheetTitle, { color: T.text, fontFamily: 'Cairo_600SemiBold' }]}>{title}</Text>
            <TouchableOpacity onPress={onClose}><X size={20} color={T.textMuted} /></TouchableOpacity>
          </View>
          {children}
        </Animated.View>
      </Pressable>
    </Modal>
  );
};

const CheckpointSection = ({
  checkpoint, onToggleExpand, onToggleTask, onToggleChecklist, onDeleteTask, onDeleteCheckpoint, onAddTask, theme,
}: {
  checkpoint: any; onToggleExpand: () => void; onToggleTask: (taskId: string) => void;
  onToggleChecklist: (taskId: string, clId: string) => void; onDeleteTask: (taskId: string) => void;
  onDeleteCheckpoint: () => void; onAddTask: () => void; theme: string;
}) => {
  const T = theme === 'dark' ? DARK : LIGHT;
  const { name, time, color, expanded, tasks, locked, icon } = checkpoint;
  const rotateAnim = useRef(new Animated.Value(expanded ? 1 : 0)).current;
  const fadeAnim = useRef(new Animated.Value(expanded ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(rotateAnim, { toValue: expanded ? 1 : 0, duration: 200, useNativeDriver: true }).start();
  }, [expanded]);

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: expanded ? 1 : 0, duration: expanded ? 250 : 150, useNativeDriver: true,
    }).start();
  }, [expanded]);

  const rotate = rotateAnim.interpolate({ inputRange: [0, 1], outputRange: ['-90deg', '0deg'] });

  const getCheckpointIcon = () => {
    const iconMap: Record<string, any> = {
      'moon': <Moon size={16} color={color} />, 'sunrise': <Sunrise size={16} color={color} />,
      'sun': <Sun size={16} color={color} />, 'cloudsun': <CloudSun size={16} color={color} />,
      'sunset': <Sunset size={16} color={color} />, 'cloudmoon': <CloudMoon size={16} color={color} />,
      'star': <Star size={16} color={color} />,
    };
    return iconMap[icon] || <Sun size={16} color={color} />;
  };

  return (
    <View style={{ marginBottom: 8, direction: 'rtl' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: expanded ? 8 : 0 }}>
        <View style={{
          backgroundColor: color, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2,
          shadowColor: color, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 1, shadowRadius: 8, elevation: 4,
        }}>
          <Text style={{ color: '#fff', fontSize: 9, fontFamily: 'Cairo_600SemiBold' }}>{time}</Text>
        </View>
        <TouchableOpacity
          onPress={onToggleExpand}
          style={{
            alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8,
            backgroundColor: `${color}22`, borderWidth: 1, borderColor: `${color}44`,
            borderRadius: 20, paddingVertical: 7, paddingHorizontal: 14,
          }}>
          {getCheckpointIcon()}
          <Text style={[RTL_TEXT, { color: T.text, fontSize: 14, fontFamily: 'Cairo_600SemiBold' }]}>{name}</Text>
          <Animated.View style={{ transform: [{ rotate }] }}>
            <ChevronDown size={14} color={color} />
          </Animated.View>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onAddTask}
          style={{
            width: 28, height: 28, borderRadius: 14, backgroundColor: `${color}22`,
            borderWidth: 1, borderColor: `${color}44`, alignItems: 'center', justifyContent: 'center',
          }}>
          <Plus size={14} color={color} />
        </TouchableOpacity>
        {!locked && (
          <TouchableOpacity
            onPress={onDeleteCheckpoint}
            style={{
              width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(239,68,68,0.1)',
              borderWidth: 1, borderColor: 'rgba(239,68,68,0.2)', alignItems: 'center', justifyContent: 'center',
            }}>
            <Trash2 size={13} color="#EF4444" />
          </TouchableOpacity>
        )}
      </View>
      {expanded && (
        <Animated.View style={{ opacity: fadeAnim, paddingLeft: 30, borderLeftWidth: 2, borderLeftColor: `${color}88`, marginLeft: 18 }}>
          {tasks.map((task: any) => (
            <TaskRow
              key={task.id} task={task} theme={theme} isUserCreated={task.userCreated}
              onToggle={() => onToggleTask(task.id)}
              onToggleChecklist={(clId) => onToggleChecklist(task.id, clId)}
              onDelete={() => onDeleteTask(task.id)}
            />
          ))}
        </Animated.View>
      )}
    </View>
  );
};

const DayCardFrame = ({ selected, theme, day, hijriDay, gregorianDay }: {
  selected: boolean; theme: string; day: string; hijriDay: number; gregorianDay: number;
}) => {
  const T = theme === 'dark' ? DARK : LIGHT;
  const scaleAnim = useRef(new Animated.Value(selected ? 1.08 : 1)).current;

  useEffect(() => {
    Animated.spring(scaleAnim, { toValue: selected ? 1.08 : 1, useNativeDriver: true }).start();
  }, [selected]);

  return (
    <Animated.View style={{
      transform: [{ scale: scaleAnim }],
      shadowColor: selected ? '#7B6CF6' : 'transparent',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: selected ? 0.5 : 0,
      shadowRadius: selected ? 8 : 0,
    }}>
      <View style={{
        width: 56, height: 56, borderRadius: 28,
        backgroundColor: selected ? 'rgba(123,108,246,0.15)' : 'rgba(255,255,255,0.03)',
        borderWidth: 1, borderColor: selected ? '#7B6CF6' : T.textMuted,
        alignItems: 'center', justifyContent: 'center', paddingVertical: 4, gap: 1,
      }}>
        <Text style={{ fontSize: 7, color: selected ? '#A5B4FC' : T.textMuted, fontFamily: 'Cairo_600SemiBold' }}>{day}</Text>
        <Text style={{ fontSize: 13, color: selected ? '#E8EAF0' : T.text, fontFamily: 'Cairo_700Bold' }}>{hijriDay}</Text>
        <Text style={{ fontSize: 7, color: T.textMuted, fontFamily: 'Cairo_400Regular' }}>{gregorianDay}</Text>
      </View>
    </Animated.View>
  );
};

const SplashScreen = ({ theme, onDone }: { theme: string; onDone: () => void }) => {
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const scaleAnim = useRef(new Animated.Value(0.7)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const shimmerOpacity = useRef(new Animated.Value(0)).current;
  const dot1Opacity = useRef(new Animated.Value(0.2)).current;
  const dot2Opacity = useRef(new Animated.Value(0.2)).current;
  const dot3Opacity = useRef(new Animated.Value(0.2)).current;

  const createPulseAnimation = (opacityValue: Animated.Value, delay: number) => {
    return Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(opacityValue, { toValue: 1, duration: 500, useNativeDriver: true }),
        Animated.timing(opacityValue, { toValue: 0.2, duration: 500, useNativeDriver: true }),
      ])
    );
  };

  useEffect(() => {
    const t1 = setTimeout(() => {
      Animated.parallel([
        Animated.timing(scaleAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
        Animated.timing(opacityAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      ]).start();
    }, 300);
    const t2 = setTimeout(() => {
      Animated.timing(shimmerOpacity, { toValue: 1, duration: 500, useNativeDriver: true }).start();
    }, 1200);
    const t3 = setTimeout(() => {
      createPulseAnimation(dot1Opacity, 0).start();
      createPulseAnimation(dot2Opacity, 200).start();
      createPulseAnimation(dot3Opacity, 400).start();
    }, 1700);
    const t4 = setTimeout(() => {
      Animated.timing(fadeAnim, { toValue: 0, duration: 800, useNativeDriver: true }).start(() => onDone());
    }, 4200);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); clearTimeout(t4); };
  }, []);

  return (
    <Animated.View style={[styles.splashContainer, { opacity: fadeAnim }]}>
      <Image source={require('./assets/islamic ornament background.png')} style={styles.splashBg} resizeMode="cover" />
      <View style={styles.splashGlow} />
      <Animated.View style={[styles.splashContent, { opacity: opacityAnim, transform: [{ scale: scaleAnim }] }]}>
        <Image source={require('./assets/logo-gradient-CGpZ72fD.png')} style={styles.logoImage} resizeMode="contain" />
        <Animated.View style={[styles.shimmerBar, { opacity: shimmerOpacity }]} />
        <Animated.Text style={[RTL_TEXT, styles.splashQuote, { opacity: shimmerOpacity, fontFamily: 'Cairo_400Regular' }]}>
          أحب الأعمال إلى الله أدومها وإن قل
        </Animated.Text>
      </Animated.View>
      <View style={{ position: 'absolute', bottom: 60, flexDirection: 'row', gap: 6 }}>
        <Animated.View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#7B6CF6', opacity: dot1Opacity }} />
        <Animated.View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#7B6CF6', opacity: dot2Opacity }} />
        <Animated.View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#7B6CF6', opacity: dot3Opacity }} />
      </View>
    </Animated.View>
  );
};

// ─── Main App ─────────────────────────────────────────────────────────────────

export default function App() {
  // ── ALL HOOKS MUST BE HERE BEFORE ANY RETURN ──────────────────────────────

  const [fontsLoaded] = useFonts({ Cairo_400Regular, Cairo_600SemiBold, Cairo_700Bold });

  const [splash, setSplash] = useState(true);
  const [theme, setTheme] = useState('dark');
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [location, setLocation] = useState<{latitude: number, longitude: number} | null>(null);
  const [structure, setStructure] = useState(() => buildDayStructure(calcPrayerTimes(new Date())));
  const [showAddTask, setShowAddTask] = useState(false);
  const [addTaskTarget, setAddTaskTarget] = useState<string | null>(null);
  const [showAddCheckpoint, setShowAddCheckpoint] = useState(false);
  const [newTaskName, setNewTaskName] = useState('');
  const [newTaskPoints, setNewTaskPoints] = useState('5');
  const [newCpName, setNewCpName] = useState('');
  const [newCpTime, setNewCpTime] = useState('');
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const [newCpColor, setNewCpColor] = useState('#7B6CF6');
  const [newCpIcon, setNewCpIcon] = useState('star');
  const [newCpRepeatType, setNewCpRepeatType] = useState('daily');
  const [newCpRepeatDays, setNewCpRepeatDays] = useState<number[]>([]);
  const [newCpNotify, setNewCpNotify] = useState(false);
  const [newTaskColor, setNewTaskColor] = useState('#7B6CF6');
  const [newTaskIcon, setNewTaskIcon] = useState('star');
  const [newTaskRepeatType, setNewTaskRepeatType] = useState('daily');
  const [newTaskRepeatDays, setNewTaskRepeatDays] = useState<number[]>([]);
  const [newTaskNotify, setNewTaskNotify] = useState(false);
  const [newTaskNotifyTime, setNewTaskNotifyTime] = useState('');
  const [showTaskTimePicker, setShowTaskTimePicker] = useState(false);
  const [newTaskHasChecklist, setNewTaskHasChecklist] = useState(false);
  const [newTaskChecklist, setNewTaskChecklist] = useState<string[]>([]);
  const [newChecklistItem, setNewChecklistItem] = useState('');
  const [loading, setLoading] = useState(false);
  const [hijriToday, setHijriToday] = useState<{day: number, month: number, year: number, monthAr: string} | null>(null);
  const scrollRef = useRef(null);

  // ── useCallback hooks ──────────────────────────────────────────────────────

  const saveData = useCallback(async () => {
    try {
      await AsyncStorage.setItem('adomha_structure', JSON.stringify(structure));
      await AsyncStorage.setItem('adomha_theme', theme);
    } catch (e) {
      console.log('Error saving data:', e);
    }
  }, [structure, theme]);

  const scheduleCheckpointNotification = useCallback(async (id: string, name: string, time: string) => {
    try {
      const [hours, minutes] = time.split(':').map(Number);
      await Notifications.scheduleNotificationAsync({
        identifier: `checkpoint_${id}`,
        content: { title: 'حان وقت ' + name, body: 'الوقت: ' + time, sound: true },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: hours,
          minute: minutes,
        },
      });
    } catch (e) {
      console.log('Error scheduling notification:', e);
    }
  }, []);

  const scheduleAllCheckpointNotifications = useCallback(async () => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    structure.forEach((item) => {
      if (item.type === 'checkpoint' && item.time) {
        scheduleCheckpointNotification(item.id, item.name, item.time);
      }
    });
  }, [structure, scheduleCheckpointNotification]);

  const calculateDailySummary = useCallback((structureData: any[]) => {
    let totalPoints = 0, prayersCompleted = 0, sunnahCompleted = 0, tasksCompleted = 0;
    const today = new Date();
    const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    structureData.forEach((item) => {
      if (item.type === 'checkpoint') {
        item.tasks.forEach((t: any) => {
          if (t.done) {
            totalPoints += t.points || 0;
            if (t.type === 'main_task') prayersCompleted++;
            else if (t.type === 'secondary_task') sunnahCompleted++;
            else tasksCompleted++;
            if (t.checklist) t.checklist.forEach((c: any) => { if (c.done) totalPoints += c.points || 0; });
          }
        });
      }
    });
    return { date: dateStr, totalPoints, prayersCompleted, sunnahCompleted, tasksCompleted };
  }, []);

  const saveTaskAndSummary = useCallback(async (cpId: string, taskId: string, done: boolean, checklistDone?: Record<string, boolean>) => {
    const today = new Date();
    const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    await saveTaskStatus(dateStr, cpId, taskId, done, checklistDone || {});
    const summary = calculateDailySummary(structure);
    await saveDailySummary(summary.date, summary.totalPoints, summary.prayersCompleted, summary.sunnahCompleted, summary.tasksCompleted);
  }, [structure, calculateDailySummary]);

  const loadData = useCallback(async () => {
    try {
      const savedStructure = await AsyncStorage.getItem('adomha_structure');
      const savedTheme = await AsyncStorage.getItem('adomha_theme');
      const today = new Date();
      const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const taskStatus = await loadTaskStatusForDate(dateStr);
      let parsedStructure = savedStructure ? JSON.parse(savedStructure) : null;
      if (taskStatus.length > 0 && parsedStructure) {
        parsedStructure = parsedStructure.map((item: any) => {
          if (item.type === 'checkpoint') {
            const cpStatus = taskStatus.filter((s: any) => s.checkpoint_id === item.id);
            return {
              ...item,
              tasks: item.tasks.map((t: any) => {
                const taskStatusItem = cpStatus.find((s: any) => s.task_id === t.id);
                if (taskStatusItem) {
                  let updatedTask = { ...t, done: taskStatusItem.done };
                  if (t.checklist && taskStatusItem.checklist_done) {
                    updatedTask = {
                      ...updatedTask,
                      checklist: t.checklist.map((c: any) => ({
                        ...c, done: taskStatusItem.checklist_done[c.id] ?? c.done
                      }))
                    };
                  }
                  return updatedTask;
                }
                return t;
              })
            };
          }
          return item;
        });
      }
      if (parsedStructure) setStructure(parsedStructure);
      if (savedTheme) setTheme(savedTheme);
      const customCheckpoints = await loadCustomCheckpoints();
      if (customCheckpoints.length > 0) {
        const customCpData = customCheckpoints.map((cp: any) => ({
          id: cp.id, type: 'checkpoint', name: cp.name, time: cp.time,
          locked: false, color: cp.color, expanded: true, icon: cp.icon, tasks: [],
          repeat_type: cp.repeat_type, repeat_days: JSON.parse(cp.repeat_days || '[]'), notify: cp.notify === 1,
        }));
        for (const cp of customCheckpoints) {
          const customTasks = await loadCustomTasksForCheckpoint(cp.id);
          const cpIndex = customCpData.findIndex((c: any) => c.id === cp.id);
          if (cpIndex >= 0 && customTasks.length > 0) {
            customCpData[cpIndex].tasks = customTasks.map((task: any) => ({
              id: task.id, type: 'regular_task', name: task.name, done: false,
              points: task.points, userCreated: true, color: task.color, icon: task.icon,
              repeat_type: task.repeat_type, repeat_days: JSON.parse(task.repeat_days || '[]'),
              notify: task.notify === 1, has_checklist: task.has_checklist === 1,
              checklist: task.has_checklist ? JSON.parse(task.checklist || '[]').map((item: any, idx: number) => ({
                id: `${task.id}_cl_${idx}`, name: item, done: false, points: 2, icon: 'heart'
              })) : undefined,
            }));
          }
        }
        setStructure((prev: any[]) => {
          const filtered = prev.filter((item: any) => !item.id.startsWith('cp_user_'));
          return [...filtered, ...customCpData].sort((a: any, b: any) => (a.time || '00:00').localeCompare(b.time || '00:00'));
        });
      }
    } catch (e) {
      console.log('Error loading data:', e);
    }
  }, []);

  const handleDateSelect = useCallback(async (date: Date) => {
    setSelectedDate(date);
    let coords = location;
    if (!coords) {
      const { status } = await Location.requestForegroundPermissionsAsync();
      coords = status === 'granted'
        ? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low })).coords
        : { latitude: 30.0444, longitude: 31.2357 };
      setLocation(coords);
      try {
        const hijri = await fetchHijriDate(new Date());
        setHijriToday(hijri);
      } catch (e) {
        console.log('Hijri fetch failed, using calculation');
      }
    }
    const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const cachedTimes = await getPrayerTimesForDate(dateStr, coords.latitude, coords.longitude);
    if (cachedTimes) {
      setStructure(buildDayStructure({ fajr: cachedTimes.fajr, sunrise: cachedTimes.sunrise, dhuhr: cachedTimes.dhuhr, asr: cachedTimes.asr, maghrib: cachedTimes.maghrib, isha: cachedTimes.isha }));
      return;
    }
    try {
      const prayerTimes = await fetchPrayerTimesForDate(date, coords.latitude, coords.longitude);
      setStructure(buildDayStructure(prayerTimes));
      await savePrayerTimes(dateStr, coords.latitude, coords.longitude, prayerTimes);
    } catch (error) {
      setStructure(buildDayStructure({ fajr: '04:30', sunrise: '06:00', dhuhr: '11:54', asr: '15:14', maghrib: '17:48', isha: '19:18' }));
    }
  }, [location]);

  const toggleTask = useCallback((cpId: string, taskId: string) => {
    setStructure((prev) => {
      let newDone = false;
      const updated = prev.map((item) => {
        if (item.id === cpId && item.type === 'checkpoint') {
          const updatedTasks = item.tasks.map((t: any) => {
            if (t.id === taskId) { newDone = !t.done; return { ...t, done: newDone }; }
            return t;
          });
          return { ...item, tasks: updatedTasks };
        }
        return item;
      });
      setTimeout(() => saveTaskAndSummary(cpId, taskId, newDone), 0);
      return updated;
    });
  }, [saveTaskAndSummary]);

  const toggleChecklist = useCallback((cpId: string, taskId: string, clId: string) => {
    setStructure((prev) => {
      let checklistDone: Record<string, boolean> = {};
      const updated = prev.map((item) => {
        if (item.id === cpId && item.type === 'checkpoint') {
          return {
            ...item,
            tasks: item.tasks.map((t: any) =>
              t.id === taskId ? {
                ...t, checklist: t.checklist?.map((c: any) => {
                  if (c.id === clId) { checklistDone[c.id] = !c.done; return { ...c, done: !c.done }; }
                  checklistDone[c.id] = c.done; return c;
                })
              } : t
            ),
          };
        }
        return item;
      });
      setTimeout(() => saveTaskAndSummary(cpId, taskId, true, checklistDone), 0);
      return updated;
    });
  }, [saveTaskAndSummary]);

  const toggleExpand = useCallback((cpId: string) => {
    setStructure((prev) => prev.map((item) => item.id === cpId ? { ...item, expanded: !item.expanded } : item));
  }, []);

  const deleteTask = useCallback((cpId: string, taskId: string) => {
    setStructure((prev) => prev.map((item) => {
      if (item.id === cpId && item.type === 'checkpoint') {
        return { ...item, tasks: item.tasks.filter((t: any) => t.id !== taskId) };
      }
      return item;
    }));
    if (taskId.startsWith('t_user_')) deleteCustomTask(taskId);
  }, []);

  const deleteCheckpoint = useCallback((cpId: string) => {
    setStructure((prev) => prev.filter((item) => item.id !== cpId));
    setShowDeleteConfirm(null);
    if (cpId.startsWith('cp_user_')) deleteCustomCheckpoint(cpId);
  }, []);

  // ── useEffect hooks ────────────────────────────────────────────────────────

  useEffect(() => {
    if (!I18nManager.isRTL) { I18nManager.allowRTL(true); I18nManager.forceRTL(true); }
    Notifications.requestPermissionsAsync();
    (async () => { await initDatabase(); })();
  }, []);

  useEffect(() => {
    (async () => {
      await AsyncStorage.removeItem('adomha_structure');
      await loadData();
    })();
  }, []);

  useEffect(() => { saveData(); }, [structure, theme]);

  useEffect(() => { scheduleAllCheckpointNotifications(); }, [structure]);

  useEffect(() => {
    const requestLocation = async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      const coords = status === 'granted'
        ? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low })).coords
        : { latitude: 30.0444, longitude: 31.2357 };
      const today = new Date();
      const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      const cachedTimes = await getPrayerTimesForDate(dateStr, coords.latitude, coords.longitude);
      if (cachedTimes) {
        setStructure(buildDayStructure({ fajr: cachedTimes.fajr, sunrise: cachedTimes.sunrise, dhuhr: cachedTimes.dhuhr, asr: cachedTimes.asr, maghrib: cachedTimes.maghrib, isha: cachedTimes.isha }));
        return;
      }
      try {
        const prayerTimes = await fetchPrayerTimesFromAPI(coords.latitude, coords.longitude);
        setStructure(buildDayStructure(prayerTimes));
        await savePrayerTimes(dateStr, coords.latitude, coords.longitude, prayerTimes);
      } catch (error) {
        setStructure(buildDayStructure({ fajr: '04:30', sunrise: '06:00', dhuhr: '11:54', asr: '15:14', maghrib: '17:48', isha: '19:18' }));
      }
    };
    requestLocation();
  }, []);

  // ── EARLY RETURNS — only after ALL hooks ──────────────────────────────────

  if (!fontsLoaded) return null;

  if (splash) return <SplashScreen theme={theme} onDone={() => setSplash(false)} />;

  if (loading) return (
    <View style={{ flex: 1, backgroundColor: theme === 'dark' ? DARK.bg : LIGHT.bg, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator size="large" color={theme === 'dark' ? DARK.accent : LIGHT.accent} />
    </View>
  );

  // ── Computed values (non-hook) after all hooks ─────────────────────────────

  const T = theme === 'dark' ? DARK : LIGHT;
  const today = new Date();

  const getMonthDays = (baseDate: Date) => {
    const year = baseDate.getFullYear();
    const month = baseDate.getMonth();
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    const prevMonthDays = [];
    for (let i = prevMonthLastDay - 9; i <= prevMonthLastDay; i++) {
      prevMonthDays.push(new Date(year, month - 1, i));
    }
    const currentMonthLastDay = new Date(year, month + 1, 0).getDate();
    const currentMonthDays = [];
    for (let i = 1; i <= currentMonthLastDay; i++) currentMonthDays.push(new Date(year, month, i));
    return [...prevMonthDays, ...currentMonthDays];
  };

  const weekDays = getMonthDays(today);

  const todayIndex = weekDays.findIndex(d => d.getDate() === today.getDate() && d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear());
  const todayScrollOffset = todayIndex * (56 + 6);

  const dailyPoints = structure.reduce((acc, item) => {
    if (item.type === 'checkpoint') {
      item.tasks.forEach((t: any) => {
        if (t.done) {
          acc += t.points || 4;
          if (t.checklist) t.checklist.forEach((c: any) => { if (c.done) acc += c.points; });
        }
      });
    }
    return acc;
  }, 0);

  // ── Helper functions (non-hook) ────────────────────────────────────────────

  const scheduleTaskNotification = async (id: string, name: string, time: string) => {
    try {
      const [hours, minutes] = time.split(':').map(Number);
      await Notifications.scheduleNotificationAsync({
        identifier: `task_${id}`,
        content: { title: 'مهمة: ' + name, body: 'الوقت: ' + time, sound: true },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: hours, minute: minutes },
      });
    } catch (e) {
      console.log('Error scheduling task notification:', e);
    }
  };

  const addChecklistItem = () => {
    if (!newChecklistItem.trim()) return;
    setNewTaskChecklist([...newTaskChecklist, newChecklistItem.trim()]);
    setNewChecklistItem('');
  };

  const removeChecklistItem = (index: number) => {
    setNewTaskChecklist(newTaskChecklist.filter((_, i) => i !== index));
  };

  const addTask = () => {
    if (!newTaskName.trim() || !addTaskTarget) return;
    const newTaskId = `t_user_${Date.now()}`;
    const newTask = {
      id: newTaskId, type: 'regular_task', name: newTaskName.trim(), done: false,
      points: parseInt(newTaskPoints) || 5, userCreated: true, color: newTaskColor,
      icon: newTaskIcon, repeat_type: newTaskRepeatType, repeat_days: newTaskRepeatDays,
      notify: newTaskNotify, has_checklist: newTaskHasChecklist,
      checklist: newTaskHasChecklist ? newTaskChecklist.map((item, idx) => ({
        id: `${newTaskId}_cl_${idx}`, name: item, done: false, points: 2, icon: 'heart'
      })) : undefined,
    };
    setStructure((prev) => prev.map((item) => {
      if (item.id === addTaskTarget && item.type === 'checkpoint') return { ...item, tasks: [...item.tasks, newTask] };
      return item;
    }));
    saveCustomTask({
      id: newTaskId, checkpoint_id: addTaskTarget, name: newTaskName.trim(),
      points: parseInt(newTaskPoints) || 5, icon: newTaskIcon, color: newTaskColor,
      repeat_type: newTaskRepeatType, repeat_days: JSON.stringify(newTaskRepeatDays),
      notify: newTaskNotify ? 1 : 0, has_checklist: newTaskHasChecklist ? 1 : 0,
      checklist: JSON.stringify(newTaskChecklist),
    });
    if (newTaskNotify && newTaskNotifyTime) scheduleTaskNotification(newTaskId, newTaskName.trim(), newTaskNotifyTime);
    setNewTaskName(''); setNewTaskPoints('5'); setNewTaskColor('#7B6CF6');
    setNewTaskIcon('star'); setNewTaskRepeatType('daily'); setNewTaskRepeatDays([]);
    setNewTaskNotify(false); setNewTaskNotifyTime(''); setNewTaskHasChecklist(false);
    setNewTaskChecklist([]); setShowAddTask(false);
  };

  const addCheckpoint = () => {
    if (!newCpName.trim() || !newCpTime) return;
    const newCpId = `cp_user_${Date.now()}`;
    const newCp = {
      id: newCpId, type: 'checkpoint', name: newCpName.trim(), time: newCpTime,
      locked: false, color: newCpColor, expanded: true, icon: newCpIcon, tasks: [],
      repeat_type: newCpRepeatType, repeat_days: newCpRepeatDays, notify: newCpNotify,
    };
    setStructure((prev) => {
      const updated = [...prev, newCp];
      return updated.sort((a, b) => (a.time || '00:00').localeCompare(b.time || '00:00'));
    });
    saveCustomCheckpoint({
      id: newCpId, name: newCpName.trim(), time: newCpTime, color: newCpColor,
      icon: newCpIcon, repeat_type: newCpRepeatType, repeat_days: JSON.stringify(newCpRepeatDays),
      notify: newCpNotify ? 1 : 0,
    });
    if (newCpNotify) scheduleCheckpointNotification(newCpId, newCpName.trim(), newCpTime);
    setNewCpName(''); setNewCpTime(''); setNewCpColor('#7B6CF6');
    setNewCpIcon('star'); setNewCpRepeatType('daily'); setNewCpRepeatDays([]);
    setNewCpNotify(false); setShowAddCheckpoint(false);
  };

  // ── RENDER ─────────────────────────────────────────────────────────────────

  return (
    <View style={[styles.container, { backgroundColor: T.bg, direction: 'rtl' }]}>
      <Image source={require('./assets/islamic ornament background.png')} style={styles.backgroundImage} resizeMode="cover" />
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} />

      {/* Header */}
      <View style={[styles.header, { backgroundColor: theme === 'dark' ? 'rgba(10,14,26,0.8)' : 'rgba(255,255,255,0.95)', borderBottomWidth: theme === 'dark' ? 0 : 1, borderBottomColor: 'rgba(0,0,0,0.08)' }]}>
        <View style={[styles.headerTop, { flexDirection: 'row', marginTop: 12 }]}>
          <Image source={theme === 'dark' ? require('./assets/logo-white-CSk-iLye.png') : require('./assets/logo-gradient-CGpZ72fD.png')} style={styles.headerLogo} resizeMode="contain" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity style={[styles.iconButton, { backgroundColor: T.surface, borderColor: T.border }]}>
              <Bell size={18} color={T.textSecondary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setTheme((t) => t === 'dark' ? 'light' : 'dark')} style={[styles.iconButton, { backgroundColor: T.surface, borderColor: T.border }]}>
              {theme === 'dark' ? <Sun size={18} color={T.textSecondary} /> : <Moon size={18} color={T.textSecondary} />}
            </TouchableOpacity>
          </View>
        </View>

        <View style={[styles.headerMiddle, { flexDirection: 'row'}]}>
          <TouchableOpacity onPress={() => setShowAddCheckpoint(true)} style={[styles.addButton, { backgroundColor: T.accentSoft, borderColor: `${T.accent}44` }]}>
            <Plus size={14} color={T.accent} />
            <Text style={[RTL_TEXT, { color: T.accent, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>إضافة محطة جديدة</Text>
          </TouchableOpacity>
          <View style={[styles.pointsBadge, { backgroundColor: T.accentSoft, borderColor: `${T.accent}33` }]}>
            <Text style={[RTL_TEXT, { color: T.accent, fontSize: 13, fontFamily: 'Cairo_600SemiBold' }]}>نقاط اليوم: {dailyPoints}</Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <TouchableOpacity
            onPress={() => { handleDateSelect(new Date()); scrollRef.current?.scrollTo({ x: todayScrollOffset, animated: true }); }}
            style={[styles.todayButton, {
              backgroundColor: selectedDate && today.getDate() === selectedDate.getDate() && today.getMonth() === selectedDate.getMonth() ? T.accent : T.surface,
              borderColor: T.border, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 12,
            }]}>
            <Calendar size={11} color={selectedDate && today.getDate() === selectedDate.getDate() && today.getMonth() === selectedDate.getMonth() ? '#fff' : T.textSecondary} />
            <Text style={[RTL_TEXT, { fontSize: 11, fontFamily: 'Cairo_400Regular', color: selectedDate && today.getDate() === selectedDate.getDate() && today.getMonth() === selectedDate.getMonth() ? '#fff' : T.textSecondary }]}>اليوم</Text>
          </TouchableOpacity>
          <Text style={[RTL_TEXT, { fontSize: 16, fontFamily: 'Cairo_700Bold', color: T.text }]}>
            {hijriToday ? `${hijriToday.monthAr} ${hijriToday.year}` : `${HIJRI_MONTHS[toHijri(today).month - 1]} ${toHijri(today).year}`}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dayCards} contentContainerStyle={{ flexDirection: 'row', gap: 6, paddingHorizontal: 4 }} ref={scrollRef}>
            {weekDays.map((d, i) => {
              const isSelected = selectedDate && d.getDate() === selectedDate.getDate() && d.getMonth() === selectedDate.getMonth() && d.getFullYear() === selectedDate.getFullYear();
              const hijriInfo = toHijri(d);
              return (
                <TouchableOpacity key={i} onPress={() => handleDateSelect(d)}>
                  <DayCardFrame selected={isSelected} theme={theme} day={ARABIC_DAYS[d.getDay()]} hijriDay={hijriInfo.day} gregorianDay={d.getDate()} />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>

      {/* Timeline */}
      <ScrollView style={styles.timeline} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={[styles.dateRow, { flexDirection: 'row' }]}>
          <Text style={[RTL_TEXT, { color: T.textMuted, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>{selectedDate.toLocaleDateString('ar-EG')}</Text>
          <Text style={[RTL_TEXT, { color: T.textMuted, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>{ARABIC_DAYS[selectedDate.getDay()]}</Text>
        </View>
        {structure.map((item) => {
          if (item.type === 'checkpoint') {
            return (
              <CheckpointSection
                key={item.id} checkpoint={item} theme={theme}
                onToggleExpand={() => toggleExpand(item.id)}
                onToggleTask={(taskId) => toggleTask(item.id, taskId)}
                onToggleChecklist={(taskId, clId) => toggleChecklist(item.id, taskId, clId)}
                onDeleteTask={(taskId) => deleteTask(item.id, taskId)}
                onDeleteCheckpoint={() => setShowDeleteConfirm(item.id)}
                onAddTask={() => { setAddTaskTarget(item.id); setShowAddTask(true); }}
              />
            );
          }
          return null;
        })}
      </ScrollView>

      {/* Add Task Bottom Sheet */}
      <BottomSheet visible={showAddTask} onClose={() => {
        setShowAddTask(false);
        setNewTaskName(''); setNewTaskPoints('5'); setNewTaskColor('#7B6CF6');
        setNewTaskIcon('star'); setNewTaskRepeatType('daily'); setNewTaskRepeatDays([]);
        setNewTaskNotify(false); setNewTaskNotifyTime(''); setNewTaskHasChecklist(false);
        setNewTaskChecklist([]); setNewChecklistItem('');
      }} title="إضافة مهمة" theme={theme}>
        <ScrollView showsVerticalScrollIndicator={false}>
          <View style={{ gap: 12 }}>
            <TextInput
              value={newTaskName} onChangeText={setNewTaskName} placeholder="اسم المهمة"
              placeholderTextColor={T.textMuted}
              style={[styles.input, RTL_TEXT, { backgroundColor: T.surface, borderColor: T.border, color: T.text, fontFamily: 'Cairo_400Regular' }]}
            />
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                value={newTaskPoints} onChangeText={setNewTaskPoints} placeholder="النقاط"
                keyboardType="numeric" placeholderTextColor={T.textMuted}
                style={[styles.pointsInput, RTL_TEXT, { backgroundColor: T.surface, borderColor: T.border, color: T.text, fontFamily: 'Cairo_400Regular' }]}
              />
              <Text style={[RTL_TEXT, { color: T.textSecondary, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>النقاط (افتراضي: 5)</Text>
            </View>

            {/* Color Picker */}
            <View style={{ gap: 6 }}>
              <Text style={[RTL_TEXT, { color: T.textSecondary, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>اللون</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {['#7B6CF6','#48CAE4','#F4A261','#90BE6D','#F77F00','#9B5DE5'].map((color) => (
                  <TouchableOpacity key={color} onPress={() => setNewTaskColor(color)}
                    style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: color, borderWidth: newTaskColor === color ? 2 : 0, borderColor: '#fff' }} />
                ))}
              </View>
            </View>

            {/* Icon Picker */}
            <View style={{ gap: 6 }}>
              <Text style={[RTL_TEXT, { color: T.textSecondary, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>الأيقونة</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[{name:'moon',icon:Moon},{name:'sun',icon:Sun},{name:'star',icon:Star},{name:'sunrise',icon:Sunrise},{name:'sunset',icon:Sunset},{name:'cloudmoon',icon:CloudMoon},{name:'cloudsun',icon:CloudSun}].map(({ name, icon: IconComponent }) => (
                  <TouchableOpacity key={name} onPress={() => setNewTaskIcon(name)}
                    style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: newTaskIcon === name ? T.accent : T.surface, borderWidth: 1, borderColor: newTaskIcon === name ? T.accent : T.border, alignItems: 'center', justifyContent: 'center' }}>
                    <IconComponent size={18} color={newTaskIcon === name ? '#fff' : T.textSecondary} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Repeat Type */}
            <View style={{ gap: 6 }}>
              <Text style={[RTL_TEXT, { color: T.textSecondary, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>التكرار</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[{key:'daily',label:'يومي'},{key:'weekly',label:'أسبوعي'},{key:'once',label:'مرة واحدة'}].map(({ key, label }) => (
                  <TouchableOpacity key={key} onPress={() => setNewTaskRepeatType(key)}
                    style={{ flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: newTaskRepeatType === key ? T.accent : T.surface, borderWidth: 1, borderColor: newTaskRepeatType === key ? T.accent : T.border, alignItems: 'center' }}>
                    <Text style={[RTL_TEXT, { color: newTaskRepeatType === key ? '#fff' : T.text, fontSize: 12, fontFamily: 'Cairo_400Regular' }]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {newTaskRepeatType === 'weekly' && (
              <View style={{ gap: 6 }}>
                <Text style={[RTL_TEXT, { color: T.textSecondary, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>أيام الأسبوع</Text>
                <View style={{ flexDirection: 'row', gap: 4 }}>
                  {['س','أ','ث','ر','خ','ج','ش'].map((day, index) => (
                    <TouchableOpacity key={index}
                      onPress={() => newTaskRepeatDays.includes(index) ? setNewTaskRepeatDays(newTaskRepeatDays.filter(d => d !== index)) : setNewTaskRepeatDays([...newTaskRepeatDays, index])}
                      style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: newTaskRepeatDays.includes(index) ? T.accent : T.surface, borderWidth: 1, borderColor: newTaskRepeatDays.includes(index) ? T.accent : T.border, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={[RTL_TEXT, { color: newTaskRepeatDays.includes(index) ? '#fff' : T.text, fontSize: 11, fontFamily: 'Cairo_400Regular' }]}>{day}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[RTL_TEXT, { color: T.text, fontSize: 14, fontFamily: 'Cairo_400Regular' }]}>تنبيه</Text>
              <Switch value={newTaskNotify} onValueChange={setNewTaskNotify} trackColor={{ false: T.border, true: T.accent }} thumbColor="#fff" />
            </View>

            {newTaskNotify && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <TouchableOpacity onPress={() => setShowTaskTimePicker(true)}
                  style={[styles.input, { flex: 1, backgroundColor: T.surface, borderColor: T.border }]}>
                  <Text style={{ color: newTaskNotifyTime ? T.text : T.textMuted, fontFamily: 'Cairo_400Regular' }}>{newTaskNotifyTime || 'وقت التنبيه'}</Text>
                </TouchableOpacity>
                {showTaskTimePicker && (
                  <DateTimePicker
                    value={newTaskNotifyTime ? new Date(`1970-01-01T${newTaskNotifyTime}:00`) : new Date()}
                    mode="time" is24Hour={true} display="default"
                    onChange={(event, selectedDate) => {
                      setShowTaskTimePicker(false);
                      if (selectedDate) {
                        setNewTaskNotifyTime(`${selectedDate.getHours().toString().padStart(2, '0')}:${selectedDate.getMinutes().toString().padStart(2, '0')}`);
                      }
                    }}
                  />
                )}
              </View>
            )}

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[RTL_TEXT, { color: T.text, fontSize: 14, fontFamily: 'Cairo_400Regular' }]}>قائمة فرعية</Text>
              <Switch value={newTaskHasChecklist} onValueChange={setNewTaskHasChecklist} trackColor={{ false: T.border, true: T.accent }} thumbColor="#fff" />
            </View>

            {newTaskHasChecklist && (
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    value={newChecklistItem} onChangeText={setNewChecklistItem} placeholder="عنصر القائمة"
                    placeholderTextColor={T.textMuted}
                    style={[styles.input, RTL_TEXT, { flex: 1, backgroundColor: T.surface, borderColor: T.border, color: T.text, fontFamily: 'Cairo_400Regular' }]}
                  />
                  <TouchableOpacity onPress={addChecklistItem}
                    style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: T.accent, alignItems: 'center', justifyContent: 'center' }}>
                    <Plus size={20} color="#fff" />
                  </TouchableOpacity>
                </View>
                {newTaskChecklist.map((item, index) => (
                  <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: T.surface, padding: 8, borderRadius: 8, borderWidth: 1, borderColor: T.border }}>
                    <Text style={[RTL_TEXT, { flex: 1, color: T.text, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>{item}</Text>
                    <TouchableOpacity onPress={() => removeChecklistItem(index)}><X size={16} color="#EF4444" /></TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            <TouchableOpacity onPress={addTask} style={styles.primaryButton}>
              <Text style={[RTL_TEXT, styles.primaryButtonText, { fontFamily: 'Cairo_600SemiBold' }]}>إضافة</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </BottomSheet>

      {/* Add Checkpoint Bottom Sheet */}
      <BottomSheet visible={showAddCheckpoint} onClose={() => {
        setShowAddCheckpoint(false);
        setNewCpName(''); setNewCpTime(''); setNewCpColor('#7B6CF6');
        setNewCpIcon('star'); setNewCpRepeatType('daily'); setNewCpRepeatDays([]); setNewCpNotify(false);
      }} title="إضافة محطة" theme={theme}>
        <ScrollView showsVerticalScrollIndicator={false}>
          <View style={{ gap: 12 }}>
            <TextInput
              value={newCpName} onChangeText={setNewCpName} placeholder="اسم المحطة"
              placeholderTextColor={T.textMuted}
              style={[styles.input, RTL_TEXT, { backgroundColor: T.surface, borderColor: T.border, color: T.text, fontFamily: 'Cairo_400Regular' }]}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TouchableOpacity onPress={() => setShowTimePicker(true)}
                style={[styles.input, { flex: 1, backgroundColor: T.surface, borderColor: T.border }]}>
                <Text style={{ color: newCpTime ? T.text : T.textMuted, fontFamily: 'Cairo_400Regular' }}>{newCpTime || 'الوقت'}</Text>
              </TouchableOpacity>
              <Text style={[RTL_TEXT, { color: T.textSecondary, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>الوقت (مطلوب)</Text>
            </View>
            {showTimePicker && (
              <DateTimePicker
                value={newCpTime ? new Date(`1970-01-01T${newCpTime}:00`) : new Date()}
                mode="time" is24Hour={true} display="default"
                onChange={(event, selectedDate) => {
                  setShowTimePicker(false);
                  if (selectedDate) {
                    setNewCpTime(`${selectedDate.getHours().toString().padStart(2, '0')}:${selectedDate.getMinutes().toString().padStart(2, '0')}`);
                  }
                }}
              />
            )}

            {/* Color Picker */}
            <View style={{ gap: 6 }}>
              <Text style={[RTL_TEXT, { color: T.textSecondary, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>اللون</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {['#7B6CF6','#48CAE4','#F4A261','#90BE6D','#F77F00','#9B5DE5'].map((color) => (
                  <TouchableOpacity key={color} onPress={() => setNewCpColor(color)}
                    style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: color, borderWidth: newCpColor === color ? 2 : 0, borderColor: '#fff' }} />
                ))}
              </View>
            </View>

            {/* Icon Picker */}
            <View style={{ gap: 6 }}>
              <Text style={[RTL_TEXT, { color: T.textSecondary, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>الأيقونة</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[{name:'moon',icon:Moon},{name:'sun',icon:Sun},{name:'star',icon:Star},{name:'sunrise',icon:Sunrise},{name:'sunset',icon:Sunset},{name:'cloudmoon',icon:CloudMoon},{name:'cloudsun',icon:CloudSun}].map(({ name, icon: IconComponent }) => (
                  <TouchableOpacity key={name} onPress={() => setNewCpIcon(name)}
                    style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: newCpIcon === name ? T.accent : T.surface, borderWidth: 1, borderColor: newCpIcon === name ? T.accent : T.border, alignItems: 'center', justifyContent: 'center' }}>
                    <IconComponent size={18} color={newCpIcon === name ? '#fff' : T.textSecondary} />
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Repeat Type */}
            <View style={{ gap: 6 }}>
              <Text style={[RTL_TEXT, { color: T.textSecondary, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>التكرار</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[{key:'daily',label:'يومي'},{key:'weekly',label:'أسبوعي'},{key:'once',label:'مرة واحدة'}].map(({ key, label }) => (
                  <TouchableOpacity key={key} onPress={() => setNewCpRepeatType(key)}
                    style={{ flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: newCpRepeatType === key ? T.accent : T.surface, borderWidth: 1, borderColor: newCpRepeatType === key ? T.accent : T.border, alignItems: 'center' }}>
                    <Text style={[RTL_TEXT, { color: newCpRepeatType === key ? '#fff' : T.text, fontSize: 12, fontFamily: 'Cairo_400Regular' }]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {newCpRepeatType === 'weekly' && (
              <View style={{ gap: 6 }}>
                <Text style={[RTL_TEXT, { color: T.textSecondary, fontSize: 13, fontFamily: 'Cairo_400Regular' }]}>أيام الأسبوع</Text>
                <View style={{ flexDirection: 'row', gap: 4 }}>
                  {['س','أ','ث','ر','خ','ج','ش'].map((day, index) => (
                    <TouchableOpacity key={index}
                      onPress={() => newCpRepeatDays.includes(index) ? setNewCpRepeatDays(newCpRepeatDays.filter(d => d !== index)) : setNewCpRepeatDays([...newCpRepeatDays, index])}
                      style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: newCpRepeatDays.includes(index) ? T.accent : T.surface, borderWidth: 1, borderColor: newCpRepeatDays.includes(index) ? T.accent : T.border, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={[RTL_TEXT, { color: newCpRepeatDays.includes(index) ? '#fff' : T.text, fontSize: 11, fontFamily: 'Cairo_400Regular' }]}>{day}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[RTL_TEXT, { color: T.text, fontSize: 14, fontFamily: 'Cairo_400Regular' }]}>تنبيه</Text>
              <Switch value={newCpNotify} onValueChange={setNewCpNotify} trackColor={{ false: T.border, true: T.accent }} thumbColor="#fff" />
            </View>

            <TouchableOpacity onPress={addCheckpoint} style={styles.primaryButton}>
              <Text style={[RTL_TEXT, styles.primaryButtonText, { fontFamily: 'Cairo_600SemiBold' }]}>إضافة</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </BottomSheet>

      {/* Delete Confirm Modal */}
      {showDeleteConfirm && (
        <Modal transparent visible animationType="fade" onRequestClose={() => setShowDeleteConfirm(null)}>
          <Pressable style={styles.modalOverlay} onPress={() => setShowDeleteConfirm(null)}>
            <View style={[styles.confirmDialog, { backgroundColor: theme === 'dark' ? '#13172A' : '#fff' }]}>
              <Text style={[RTL_TEXT, styles.confirmText, { color: T.text, fontFamily: 'Cairo_400Regular' }]}>سيتم حذف المحطة وجميع المهام التابعة لها. هل تريد المتابعة؟</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity onPress={() => deleteCheckpoint(showDeleteConfirm)} style={styles.deleteButton}>
                  <Text style={[RTL_TEXT, styles.deleteButtonText, { fontFamily: 'Cairo_600SemiBold' }]}>حذف</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setShowDeleteConfirm(null)} style={[styles.cancelButton, { backgroundColor: T.surface, borderColor: T.border }]}>
                  <Text style={[RTL_TEXT, { color: T.text, fontSize: 14, fontFamily: 'Cairo_400Regular' }]}>إلغاء</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Pressable>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, minHeight: '100%' },
  backgroundImage: { ...StyleSheet.absoluteFillObject, opacity: 0.15 },
  splashContainer: { ...StyleSheet.absoluteFillObject, backgroundColor: '#0A0E1A', alignItems: 'center', justifyContent: 'center', zIndex: 9999 },
  splashBg: { ...StyleSheet.absoluteFillObject },
  splashGlow: { ...StyleSheet.absoluteFillObject },
  splashContent: { alignItems: 'center', gap: 24 },
  logoImage: { width: 200, height: 80 },
  shimmerBar: { width: 120, height: 2, backgroundColor: '#7B6CF6', borderRadius: 1 },
  splashQuote: { color: 'rgba(165,180,252,0.9)', fontSize: 16, letterSpacing: 1, paddingHorizontal: 20 },
  header: { paddingHorizontal: 16, paddingTop: 16 },
  headerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  iconButton: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  headerLogo: { width: 80, height: 30 },
  headerMiddle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  addButton: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingVertical: 7, paddingHorizontal: 12, borderWidth: 1 },
  pointsBadge: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1 },
  dayCards: { paddingBottom: 12, flex: 1 },
  todayButton: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1 },
  timeline: { flex: 1, paddingHorizontal: 16, paddingTop: 12 },
  dateRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  bottomSheet: { width: '100%', maxWidth: 480, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 32, maxHeight: '85%' },
  sheetHandle: { width: 40, height: 4, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 2, alignSelf: 'center', marginBottom: 16 },
  sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  sheetTitle: { fontSize: 17 },
  input: { width: '100%', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, fontSize: 14 },
  pointsInput: { width: 80, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, fontSize: 14 },
  primaryButton: { width: '100%', paddingVertical: 12, borderRadius: 10, backgroundColor: '#7B6CF6', alignItems: 'center', marginTop: 8 },
  primaryButtonText: { color: '#fff', fontSize: 15 },
  confirmDialog: { margin: 24, padding: 24, borderRadius: 16, maxWidth: 340, width: '100%' },
  confirmText: { fontSize: 15, lineHeight: 22, marginBottom: 20 },
  deleteButton: { flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: '#EF4444', alignItems: 'center' },
  deleteButtonText: { color: '#fff', fontSize: 14 },
  cancelButton: { flex: 1, paddingVertical: 10, borderRadius: 10, borderWidth: 1, alignItems: 'center' },
});