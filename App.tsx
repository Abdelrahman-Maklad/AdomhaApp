// @ts-nocheck
import { useState, useEffect, useRef, useCallback } from 'react';
import { I18nManager } from 'react-native';
import { SvgUri } from 'react-native-svg';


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

const CHECKPOINT_ICONS: Record<string, any> = {
  'الفجر': Moon,
  'الشروق': Sunrise,
  'الظهر': Sun,
  'العصر': CloudSun,
  'المغرب': Sunset,
  'العشاء': CloudMoon,
  'الثلث الأخير من الليل': Star,
};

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


function getDayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date.getTime() - start.getTime();
  const oneDay = 1000 * 60 * 60 * 24;
  return Math.floor(diff / oneDay);
}

function formatTime(hour: number): string {
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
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
      id: 'cp_fajr',
      type: 'checkpoint',
      name: 'الفجر',
      time: times.fajr,
      locked: true,
      color: '#7B6CF6',
      expanded: true,
      icon: 'moon',
      tasks: [
        { id: 't_fajr_sunnah', type: 'secondary_task', name: 'سنة الفجر (ركعتان)', done: false, points: 5, icon: 'book' },
        {
          id: 't_fajr_main',
          type: 'main_task',
          name: 'صلاة الفجر',
          done: false,
          points: 4,
          icon: 'pray',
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
      id: 'cp_sunrise',
      type: 'checkpoint',
      name: 'الشروق',
      time: times.sunrise,
      locked: false,
      color: '#F4A261',
      expanded: true,
      icon: 'sunrise',
      tasks: [
        { id: 't_sabah', type: 'regular_task', name: 'أذكار الصباح', done: false, points: 5, icon: 'sun' },
        { id: 't_duha', type: 'secondary_task', name: 'صلاة الضحى', done: false, points: 5, icon: 'sun' },
      ],
    },
    {
      id: 'cp_dhuhr',
      type: 'checkpoint',
      name: 'الظهر',
      time: times.dhuhr,
      locked: true,
      color: '#48CAE4',
      expanded: true,
      icon: 'sun',
      tasks: [
        { id: 't_dhuhr_sunnah_before', type: 'secondary_task', name: 'سنة قبل الظهر (٤ ركعات)', done: false, points: 5, icon: 'book' },
        {
          id: 't_dhuhr_main',
          type: 'main_task',
          name: 'صلاة الظهر',
          done: false,
          points: 4,
          icon: 'pray',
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
      id: 'cp_asr',
      type: 'checkpoint',
      name: 'العصر',
      time: times.asr,
      locked: true,
      color: '#90BE6D',
      expanded: true,
      icon: 'cloudsun',
      tasks: [
        {
          id: 't_asr_main',
          type: 'main_task',
          name: 'صلاة العصر',
          done: false,
          points: 4,
          icon: 'pray',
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
      id: 'cp_maghrib',
      type: 'checkpoint',
      name: 'المغرب',
      time: times.maghrib,
      locked: true,
      color: '#F77F00',
      expanded: true,
      icon: 'sunset',
      tasks: [
        {
          id: 't_maghrib_main',
          type: 'main_task',
          name: 'صلاة المغرب',
          done: false,
          points: 4,
          icon: 'pray',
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
      id: 'cp_isha',
      type: 'checkpoint',
      name: 'العشاء',
      time: times.isha,
      locked: true,
      color: '#9B5DE5',
      expanded: true,
      icon: 'cloudmoon',
      tasks: [
        {
          id: 't_isha_main',
          type: 'main_task',
          name: 'صلاة العشاء',
          done: false,
          points: 4,
          icon: 'pray',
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
      id: 'cp_lastthird',
      type: 'checkpoint',
      name: 'الثلث الأخير من الليل',
      time: lastThirdTime,
      locked: false,
      color: '#7B6CF6',
      expanded: true,
      icon: 'star',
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
  return d;
}

const TaskIcon = ({ name, size = 16, color = '#7B6CF6' }: { name: string; size?: number; color?: string }) => {
  const icons: Record<string, any> = {
    book: BookOpen,
    users: Users,
    clock: Clock,
    heart: Heart,
    pray: Sparkles,
    sun: Sun,
    moon: Moon,
    star: Star,
  };
  const IconComponent = icons[name] || BookOpen;
  return <IconComponent size={size} color={color} />;
};

const CheckpointIcon = ({ name, size = 18, color = '#7B6CF6' }: { name: string; size?: number; color?: string }) => {
  const icons: Record<string, any> = {
    moon: Moon,
    sunrise: Sunrise,
    sun: Sun,
    cloudsun: CloudSun,
    sunset: Sunset,
    cloudmoon: CloudMoon,
    star: Star,
  };
  const IconComponent = icons[name] || Sun;
  return <IconComponent size={size} color={color} />;
};

const Checkbox = ({ done, onChange, size = 22, color = '#7B6CF6' }: { done: boolean; onChange: () => void; size?: number; color?: string }) => (
  <TouchableOpacity
    onPress={onChange}
    style={{
      width: size,
      height: size,
      borderRadius: size * 0.3,
      borderWidth: 2,
      borderColor: done ? color : 'rgba(255,255,255,0.2)',
      backgroundColor: done ? color : 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
    }}>
    {done && <Check size={size * 0.6} color="#fff" strokeWidth={3} />}
  </TouchableOpacity>
);

const TaskRow = ({
  task,
  onToggle,
  onToggleChecklist,
  onDelete,
  theme,
  isUserCreated,
}: {
  task: any;
  onToggle: () => void;
  onToggleChecklist: (id: string) => void;
  onDelete: () => void;
  theme: string;
  isUserCreated?: boolean;
}) => {
  const T = theme === 'dark' ? DARK : LIGHT;
  const typeColors: Record<string, string> = {
    main_task: '#7B6CF6',
    secondary_task: '#48CAE4',
    regular_task: '#90BE6D',
  };
  const color = task.color || typeColors[task.type] || '#7B6CF6';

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
      'mosque': <SvgUri width={16} height={16} uri={require('./assets/mosque-svgrepo-com.svg')} fill={color} />,
    };
    return iconMap[task.icon] || <BookOpen size={16} color={color} />;
  };

  return (
    <View style={{ direction: 'rtl' }}>
      <View
        style={{
          flexDirection: 'row-reverse',
          alignItems: 'center',
          gap: 10,
          padding: 8,
          backgroundColor: T.surface,
          borderRadius: 10,
          marginBottom: 4,
          borderWidth: 1,
          borderColor: T.border,
          opacity: task.done ? 0.6 : 1,
        }}>
        <Checkbox done={task.done} onChange={onToggle} color={color} />
        {isUserCreated && (
          <TouchableOpacity onPress={onDelete} style={{ padding: 2 }}>
            <X size={14} color="rgba(239,68,68,0.5)" />
          </TouchableOpacity>
        )}
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {task.type === 'main_task'}
          {getTaskIcon()}
          <Text
            style={[RTL_TEXT, {
              color: task.done ? T.textMuted : T.text,
              fontSize: 14,
              flex: 1,
              textDecorationLine: task.done ? 'line-through' : 'none',
            }]}>
            {task.name}
          </Text>
        </View>
      </View>
      {task.checklist && task.done && (
        <View style={{ paddingRight: 28, marginBottom: 4 }}>
          {task.checklist.map((item: any) => (
            <View key={item.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 5 }}>
              <Checkbox done={item.done} onChange={() => onToggleChecklist(item.id)} size={18} color="#48CAE4" />
              <Text style={[RTL_TEXT, { flex: 1, color: T.textSecondary, fontSize: 13 }]}>
                <Text style={{ color: T.textMuted, fontSize: 11 }}>({item.points} نقاط)</Text> {item.name}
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
  visible,
  onClose,
  title,
  children,
  theme,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  theme: string;
}) => {
  const T = theme === 'dark' ? DARK : LIGHT;
  const translateY = useRef(new Animated.Value(visible ? 0 : 300)).current;

  useEffect(() => {
    Animated.timing(translateY, {
      toValue: visible ? 0 : 300,
      duration: 300,
      useNativeDriver: true,
    } as Animated.TimingAnimationConfig).start();
  }, [visible]);

  if (!visible) return null;

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <Animated.View
          style={[
            styles.bottomSheet,
            {
              backgroundColor: theme === 'dark' ? '#13172A' : '#FFFFFF',
              transform: [{ translateY }],
            },
          ]}
          onStartShouldSetResponder={() => true}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={[RTL_TEXT, styles.sheetTitle, { color: T.text }]}>{title}</Text>
            <TouchableOpacity onPress={onClose}>
              <X size={20} color={T.textMuted} />
            </TouchableOpacity>
          </View>
          {children}
        </Animated.View>
      </Pressable>
    </Modal>
  );
};

const CheckpointSection = ({
  checkpoint,
  onToggleExpand,
  onToggleTask,
  onToggleChecklist,
  onDeleteTask,
  onDeleteCheckpoint,
  onAddTask,
  theme,
}: {
  checkpoint: any;
  onToggleExpand: () => void;
  onToggleTask: (taskId: string) => void;
  onToggleChecklist: (taskId: string, clId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onDeleteCheckpoint: () => void;
  onAddTask: () => void;
  theme: string;
}) => {
  const T = theme === 'dark' ? DARK : LIGHT;
  const { name, time, color, expanded, tasks, locked, icon } = checkpoint;
  const rotateAnim = useRef(new Animated.Value(expanded ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(rotateAnim, {
      toValue: expanded ? 1 : 0,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [expanded]);

  useEffect(() => {
  if (!I18nManager.isRTL) {
    I18nManager.forceRTL(true);
    I18nManager.allowRTL(true);
    // app must reload after this change
  }
  }, []);

  const rotate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['-90deg', '0deg'],
  });

  const getCheckpointIcon = () => {
    const iconMap: Record<string, any> = {
      'moon': <Moon size={16} color={color} />,
      'sunrise': <Sunrise size={16} color={color} />,
      'sun': <Sun size={16} color={color} />,
      'cloudsun': <CloudSun size={16} color={color} />,
      'sunset': <Sunset size={16} color={color} />,
      'cloudmoon': <CloudMoon size={16} color={color} />,
      'star': <Star size={16} color={color} />,
    };
    return iconMap[icon] || <Sun size={16} color={color} />;
  };

  return (
    <View style={{ marginBottom: 8, direction: 'rtl' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: expanded ? 8 : 0 }}>
        <View style={{ backgroundColor: color, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, shadowColor: color, shadowOffset: { width: 0, height: 0 }, shadowOpacity: 1, shadowRadius: 8, elevation: 4 }}>
          <Text style={{ color: '#fff', fontSize: 9, fontWeight: '600' }}>{time}</Text>
        </View>
        <TouchableOpacity
          onPress={onToggleExpand}
          style={{
            alignSelf: 'flex-start',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            backgroundColor: `${color}22`,
            borderWidth: 1,
            borderColor: `${color}44`,
            borderRadius: 20,
            paddingVertical: 7,
            paddingHorizontal: 14,
          }}>
          {getCheckpointIcon()}
          <Text style={[RTL_TEXT, {color: T.text, fontSize: 14, fontWeight: '600' }]}>{name}</Text>
          <Animated.View style={{ transform: [{ rotate }] }}>
            <ChevronDown size={14} color={color} />
          </Animated.View>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onAddTask}
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            backgroundColor: `${color}22`,
            borderWidth: 1,
            borderColor: `${color}44`,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Plus size={14} color={color} />
        </TouchableOpacity>
        {!locked && (
          <TouchableOpacity
            onPress={onDeleteCheckpoint}
            style={{
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: 'rgba(239,68,68,0.1)',
              borderWidth: 1,
              borderColor: 'rgba(239,68,68,0.2)',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Trash2 size={13} color="#EF4444" />
          </TouchableOpacity>
        )}
      </View>

      {expanded && (
        <View style={{ paddingLeft: 30, borderLeftWidth: 2, borderLeftColor: `${color}44`, marginLeft: 18 }}>
          {tasks.map((task: any) => (
            <TaskRow
              key={task.id}
              task={task}
              theme={theme}
              isUserCreated={task.userCreated}
              onToggle={() => onToggleTask(task.id)}
              onToggleChecklist={(clId) => onToggleChecklist(task.id, clId)}
              onDelete={() => onDeleteTask(task.id)}
            />
          ))}
        </View>
      )}
    </View>
  );
};

const DayCardFrame = ({ selected, theme, day, hijriDay, prayerDots }: { selected: boolean; theme: string; day: string; hijriDay: number; prayerDots: boolean[] }) => {
  const T = theme === 'dark' ? DARK : LIGHT;
  const scaleAnim = useRef(new Animated.Value(selected ? 1.08 : 1)).current;

  useEffect(() => {
    Animated.spring(scaleAnim, {
      toValue: selected ? 1.08 : 1,
      useNativeDriver: true,
    }).start();
  }, [selected]);

  return (
    <Animated.View
      style={{
        transform: [{ scale: scaleAnim }],
        shadowColor: selected ? '#7B6CF6' : 'transparent',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: selected ? 0.5 : 0,
        shadowRadius: selected ? 8 : 0,
      }}>
      <View
        style={{
          width: 62,
          height: 72,
          backgroundColor: selected ? 'rgba(123,108,246,0.15)' : 'rgba(255,255,255,0.03)',
          borderRadius: 8,
          borderWidth: 0.85,
          borderColor: selected ? '#7B6CF6' : T.textMuted,
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: 4,
          gap: 2,
        }}>
        <Text style={[RTL_TEXT, { fontSize: 8, color: selected ? '#A5B4FC' : T.textMuted, fontWeight: '600' }]}>{day}</Text>
        <Text style={{ fontSize: 14, color: selected ? '#E8EAF0' : T.textMuted, fontWeight: '700' }}>{hijriDay}</Text>
        <View style={{ flexDirection: 'row', gap: 2, marginTop: 2 }}>
          {prayerDots.map((done, i) => (
            <View
              key={i}
              style={{
                width: 4,
                height: 4,
                borderRadius: 2,
                backgroundColor: done ? '#7B6CF6' : 'rgba(255,255,255,0.15)',
              }}
            />
          ))}
        </View>
      </View>
    </Animated.View>
  );
};

const SplashScreen = ({ theme, onDone }: { theme: string; onDone: () => void }) => {
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const scaleAnim = useRef(new Animated.Value(0.7)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;
  const shimmerOpacity = useRef(new Animated.Value(0)).current;
  const dotsOpacity = useRef(new Animated.Value(0)).current;
  const dotsScale = useRef(Array(3).fill(0)).current.map(() => useRef(new Animated.Value(0)).current);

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
      Animated.timing(dotsOpacity, { toValue: 1, duration: 500, useNativeDriver: true }).start();
      dotsScale[1].setValue(1);
    }, 1700);

    const t4 = setTimeout(() => {
      Animated.timing(fadeAnim, { toValue: 0, duration: 800, useNativeDriver: true }).start(() => {
        onDone();
      });
    }, 4200);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, []);

  return (
    <Animated.View style={[styles.splashContainer, { opacity: fadeAnim }]}>
      <Image source={require('./assets/islamic ornament background.png')} style={styles.splashBg} resizeMode="cover" />
      <View style={styles.splashGlow} />
      <Animated.View style={[styles.splashContent, { opacity: opacityAnim, transform: [{ scale: scaleAnim }] }]}>
        <Image source={require('./assets/logo-gradient-CGpZ72fD.png')} style={styles.logoImage} resizeMode="contain" />
        <Animated.View style={[styles.shimmerBar, { opacity: shimmerOpacity }]} />
        <Animated.Text style={[RTL_TEXT, styles.splashQuote, { opacity: shimmerOpacity }]}>
          أحب الأعمال إلى الله أدومها وإن قل
        </Animated.Text>
      </Animated.View>
      <Animated.View style={[styles.splashDots, { opacity: dotsOpacity }]}>
        {dotsScale.map((scale, i) => (
          <Animated.View
            key={i}
            style={{
              width: i === 1 ? 20 : 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: i === 1 ? '#7B6CF6' : 'rgba(255,255,255,0.2)',
              transform: [{ scale }],
            }}
          />
        ))}
      </Animated.View>
    </Animated.View>
  );
};

export default function App() {
  const [splash, setSplash] = useState(true);
  const [theme, setTheme] = useState('dark');
  const [selectedDay, setSelectedDay] = useState(3);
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

  const T = theme === 'dark' ? DARK : LIGHT;
  const today = new Date();

  useEffect(() => {
    if (!I18nManager.isRTL) {
      I18nManager.allowRTL(true);
      I18nManager.forceRTL(true);
    }
    // Request notification permissions on app load
    Notifications.requestPermissionsAsync();
  }, []);

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() - 3 + i);
    return d;
  });

  const dailyPoints = structure.reduce((acc, item) => {
    if (item.type === 'checkpoint') {
      item.tasks.forEach((t: any) => {
        if (t.done) {
          acc += t.points || 4;
          if (t.checklist) t.checklist.forEach((c: any) => { if (c.done) acc += c.points; });
        }
      });
    } else if (item.type === 'standalone_task' && item.task?.done) {
      acc += item.task.points || 5;
    }
    return acc;
  }, 0);

  useEffect(() => {
    (async () => {
      await AsyncStorage.removeItem('adomha_structure');
      await loadData();
    })();
  }, []);

  useEffect(() => {
    saveData();
  }, [structure, theme]);

  // Schedule notifications when structure changes
  useEffect(() => {
    scheduleAllCheckpointNotifications();
  }, [structure]);

  useEffect(() => {
  const requestLocation = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    
    const coords = status === 'granted'
      ? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low })).coords
      : { latitude: 30.0444, longitude: 31.2357 }; // fallback: Cairo

    try {
      const prayerTimes = await fetchPrayerTimesFromAPI(coords.latitude, coords.longitude);
      setStructure(buildDayStructure(prayerTimes));
    } catch (error) {
        console.log('API failed, using Cairo defaults');
        const prayerTimes = {
          fajr: '04:30', sunrise: '06:00', dhuhr: '11:54',
          asr: '15:14', maghrib: '17:48', isha: '19:18',
        };
        setStructure(buildDayStructure(prayerTimes));
    }
  };
  requestLocation();
}, []);

  const saveData = async () => {
    try {
      await AsyncStorage.setItem('adomha_structure', JSON.stringify(structure));
      await AsyncStorage.setItem('adomha_theme', theme);
    } catch (e) {
      console.log('Error saving data:', e);
    }
  };

  // Schedule a daily local notification for a checkpoint
  const scheduleCheckpointNotification = async (id: string, name: string, time: string) => {
    try {
      const [hours, minutes] = time.split(':').map(Number);
      await Notifications.scheduleNotificationAsync({
        identifier: id,
        content: {
          title: 'حان وقت ' + name,
          body: 'الوقت: ' + time,
          sound: true,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour: hours,
          minute: minutes,
        },
        identifier: `checkpoint_${id}`,
      });
    } catch (e) {
      console.log('Error scheduling notification:', e);
    }
  };

  // Schedule all checkpoint notifications
  const scheduleAllCheckpointNotifications = async () => {
    await Notifications.cancelAllScheduledNotificationsAsync();
    structure.forEach((item) => {
      if (item.type === 'checkpoint' && item.time) {
        scheduleCheckpointNotification(item.id, item.name, item.time);
      }
    });
  };

  const loadData = async () => {
    try {
      const savedStructure = await AsyncStorage.getItem('adomha_structure');
      const savedTheme = await AsyncStorage.getItem('adomha_theme');
      if (savedStructure) {
        setStructure(JSON.parse(savedStructure));
      }
      if (savedTheme) {
        setTheme(savedTheme);
      }
    } catch (e) {
      console.log('Error loading data:', e);
    }
  };

  const toggleTask = useCallback((cpId: string, taskId: string) => {
    setStructure((prev) =>
      prev.map((item) => {
        if (item.id === cpId && item.type === 'checkpoint') {
          return { ...item, tasks: item.tasks.map((t: any) => (t.id === taskId ? { ...t, done: !t.done } : t)) };
        }
        return item;
      })
    );
  }, []);

  const toggleChecklist = useCallback((cpId: string, taskId: string, clId: string) => {
    setStructure((prev) =>
      prev.map((item) => {
        if (item.id === cpId && item.type === 'checkpoint') {
          return {
            ...item,
            tasks: item.tasks.map((t: any) =>
              t.id === taskId
                ? { ...t, checklist: t.checklist?.map((c: any) => (c.id === clId ? { ...c, done: !c.done } : c)) }
                : t
            ),
          };
        }
        return item;
      })
    );
  }, []);

  const toggleExpand = useCallback((cpId: string) => {
    setStructure((prev) => prev.map((item) => (item.id === cpId ? { ...item, expanded: !item.expanded } : item)));
  }, []);

  const deleteTask = useCallback((cpId: string, taskId: string) => {
    setStructure((prev) =>
      prev.map((item) => {
        if (item.id === cpId && item.type === 'checkpoint') {
          return { ...item, tasks: item.tasks.filter((t: any) => t.id !== taskId) };
        }
        return item;
      })
    );
  }, []);

  const deleteCheckpoint = useCallback((cpId: string) => {
    setStructure((prev) => prev.filter((item) => item.id !== cpId));
    setShowDeleteConfirm(null);
  }, []);

  const addTask = () => {
    if (!newTaskName.trim() || !addTaskTarget) return;
    const newTask = {
      id: `t_user_${Date.now()}`,
      type: 'regular_task',
      name: newTaskName.trim(),
      done: false,
      points: parseInt(newTaskPoints) || 5,
      userCreated: true,
    };
    setStructure((prev) =>
      prev.map((item) => {
        if (item.id === addTaskTarget && item.type === 'checkpoint') {
          return { ...item, tasks: [...item.tasks, newTask] };
        }
        return item;
      })
    );
    setNewTaskName('');
    setNewTaskPoints('5');
    setShowAddTask(false);
  };

  const addCheckpoint = () => {
    if (!newCpName.trim() || !newCpTime) return;
    const newCp = {
      id: `cp_user_${Date.now()}`,
      type: 'checkpoint',
      name: newCpName.trim(),
      time: newCpTime,
      locked: false,
      color: '#7B6CF6',
      expanded: true,
      icon: 'star',
      tasks: [],
    };
    setStructure((prev) => {
      const updated = [...prev, newCp];
      return updated.sort((a, b) => {
        const tA = a.time || '00:00';
        const tB = b.time || '00:00';
        return tA.localeCompare(tB);
      });
    });
    scheduleCheckpointNotification(newCp.id, newCp.name, newCp.time);
    setNewCpName('');
    setNewCpTime('');
    setShowAddCheckpoint(false);
  };

  if (splash) {
    return <SplashScreen theme={theme} onDone={() => setSplash(false)} />;
  }

  return (
    <View style={[styles.container, { backgroundColor: T.bg, direction: 'rtl' }]}>
      <Image source={require('./assets/islamic ornament background.png')} style={styles.backgroundImage} resizeMode="cover" />
      <StatusBar barStyle={theme === 'dark' ? 'light-content' : 'dark-content'} />
      <View style={[styles.header, { backgroundColor: theme === 'dark' ? 'rgba(10,14,26,0.8)' : 'rgba(255,255,255,0.95)', borderBottomWidth: theme === 'dark' ? 0 : 1, borderBottomColor: 'rgba(0,0,0,0.08)' }]}>
        <View style={[styles.headerTop, { flexDirection: 'row' }]}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TouchableOpacity
              style={[styles.iconButton, { backgroundColor: T.surface, borderColor: T.border }]}>
              <Bell size={18} color={T.textSecondary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              style={[styles.iconButton, { backgroundColor: T.surface, borderColor: T.border }]}>
              {theme === 'dark' ? <Sun size={18} color={T.textSecondary} /> : <Moon size={18} color={T.textSecondary} />}
            </TouchableOpacity>
          </View>
          <Image source={theme === 'dark' ? require('./assets/logo-white-CSk-iLye.png') : require('./assets/logo-gradient-CGpZ72fD.png')} style={styles.headerLogo} resizeMode="contain" />
        </View>

        <View style={[styles.headerMiddle, { flexDirection: 'row' }]}>
          <TouchableOpacity
            onPress={() => setShowAddCheckpoint(true)}
            style={[styles.addButton, { backgroundColor: T.accentSoft, borderColor: `${T.accent}44` }]}>
            <Plus size={14} color={T.accent} />
            <Text style={[RTL_TEXT, { color: T.accent, fontSize: 13 }]}>إضافة محطة جديدة</Text>
          </TouchableOpacity>
          <View style={[styles.pointsBadge, { backgroundColor: T.accentSoft, borderColor: `${T.accent}33` }]}>
            <Text style={[RTL_TEXT, { color: T.accent, fontSize: 13, fontWeight: '600' }]}>نقاط اليوم: {dailyPoints}</Text>
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dayCards} contentContainerStyle={{ flexDirection: 'row', gap: 6, paddingHorizontal: 4 }}>
          <TouchableOpacity
            onPress={() => setSelectedDay(3)}
            style={[
              styles.todayButton,
              { backgroundColor: selectedDay === 3 ? T.accent : T.surface, borderColor: T.border },
            ]}>
            <Calendar size={11} color={selectedDay === 3 ? '#fff' : T.textSecondary} />
            <Text style={[RTL_TEXT, { fontSize: 11, color: selectedDay === 3 ? '#fff' : T.textSecondary }]}>اليوم</Text>
          </TouchableOpacity>
          {weekDays.map((d, i) => {
            const prayerIds = ['cp_fajr', 'cp_dhuhr', 'cp_asr', 'cp_maghrib', 'cp_isha'];
            const dots = prayerIds.map((pid) => {
              const cp = structure.find((s) => s.id === pid);
              if (!cp || i !== 3) return false;
              return cp.tasks.some((t: any) => t.id.includes('main') && t.done);
            });
            return (
              <TouchableOpacity key={i} onPress={() => setSelectedDay(i)}>
                <DayCardFrame selected={selectedDay === i} theme={theme} day={ARABIC_DAYS[d.getDay()]} hijriDay={toHijri(d)} prayerDots={dots} />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView style={styles.timeline} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={[styles.dateRow, { flexDirection: 'row' }]}>
          <Text style={[RTL_TEXT, { color: T.textMuted, fontSize: 13 }]}>{today.toLocaleDateString('ar-EG')}</Text>
          <Text style={[RTL_TEXT, { color: T.textMuted, fontSize: 13 }]}>{ARABIC_DAYS[today.getDay()]}</Text>
        </View>

        {structure.map((item) => {
          if (item.type === 'checkpoint') {
            return (
              <CheckpointSection
                key={item.id}
                checkpoint={item}
                theme={theme}
                onToggleExpand={() => toggleExpand(item.id)}
                onToggleTask={(taskId) => toggleTask(item.id, taskId)}
                onToggleChecklist={(taskId, clId) => toggleChecklist(item.id, taskId, clId)}
                onDeleteTask={(taskId) => deleteTask(item.id, taskId)}
                onDeleteCheckpoint={() => setShowDeleteConfirm(item.id)}
                onAddTask={() => {
                  setAddTaskTarget(item.id);
                  setShowAddTask(true);
                }}
              />
            );
          }
          return null;
        })}
      </ScrollView>

      <BottomSheet visible={showAddTask} onClose={() => setShowAddTask(false)} title="إضافة مهمة" theme={theme}>
        <View style={{ gap: 12 }}>
          <TextInput
            value={newTaskName}
            onChangeText={setNewTaskName}
            placeholder="اسم المهمة"
            placeholderTextColor={T.textMuted}
            style={[styles.input, RTL_TEXT, { backgroundColor: T.surface, borderColor: T.border, color: T.text }]}
          />
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput
              value={newTaskPoints}
              onChangeText={setNewTaskPoints}
              placeholder="النقاط"
              keyboardType="numeric"
              placeholderTextColor={T.textMuted}
              style={[styles.pointsInput, RTL_TEXT, { backgroundColor: T.surface, borderColor: T.border, color: T.text }]}
            />
            <Text style={[RTL_TEXT, { color: T.textSecondary, fontSize: 13 }]}>النقاط (افتراضي: 5)</Text>
          </View>
          <TouchableOpacity
            onPress={addTask}
            style={styles.primaryButton}>
            <Text style={[RTL_TEXT, styles.primaryButtonText]}>إضافة</Text>
          </TouchableOpacity>
        </View>
      </BottomSheet>

      <BottomSheet visible={showAddCheckpoint} onClose={() => setShowAddCheckpoint(false)} title="إضافة محطة" theme={theme}>
        <View style={{ gap: 12 }}>
          <TextInput
            value={newCpName}
            onChangeText={setNewCpName}
            placeholder="اسم المحطة"
            placeholderTextColor={T.textMuted}
            style={[styles.input, RTL_TEXT, { backgroundColor: T.surface, borderColor: T.border, color: T.text }]}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity
              onPress={() => setShowTimePicker(true)}
              style={[styles.input, RTL_TEXT, { flex: 1, backgroundColor: T.surface, borderColor: T.border, color: T.text }]}>
              <Text style={{ color: newCpTime ? T.text : T.textMuted }}>{newCpTime || 'الوقت'}</Text>
            </TouchableOpacity>
            <Text style={[RTL_TEXT, { color: T.textSecondary, fontSize: 13 }]}>الوقت (مطلوب)</Text>
          </View>
          {showTimePicker && (
            <DateTimePicker
              value={newCpTime ? new Date(`1970-01-01T${newCpTime}:00`) : new Date()}
              mode="time"
              is24Hour={true}
              display="default"
              onChange={(event, selectedDate) => {
                setShowTimePicker(false);
                if (selectedDate) {
                  const hours = selectedDate.getHours().toString().padStart(2, '0');
                  const minutes = selectedDate.getMinutes().toString().padStart(2, '0');
                  setNewCpTime(`${hours}:${minutes}`);
                }
              }}
            />
          )}
          <TouchableOpacity
            onPress={addCheckpoint}
            style={styles.primaryButton}>
            <Text style={[RTL_TEXT, styles.primaryButtonText]}>إضافة</Text>
          </TouchableOpacity>
        </View>
      </BottomSheet>

      {showDeleteConfirm && (
        <Modal transparent visible animationType="fade" onRequestClose={() => setShowDeleteConfirm(null)}>
          <Pressable style={styles.modalOverlay} onPress={() => setShowDeleteConfirm(null)}>
            <View style={[styles.confirmDialog, { backgroundColor: theme === 'dark' ? '#13172A' : '#fff' }]}>
              <Text style={[RTL_TEXT, styles.confirmText, { color: T.text }]}>سيتم حذف المحطة وجميع المهام التابعة لها. هل تريد المتابعة؟</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  onPress={() => deleteCheckpoint(showDeleteConfirm)}
                  style={styles.deleteButton}>
                  <Text style={[RTL_TEXT, styles.deleteButtonText]}>حذف</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setShowDeleteConfirm(null)}
                  style={[styles.cancelButton, { backgroundColor: T.surface, borderColor: T.border }]}>
                  <Text style={[RTL_TEXT, { color: T.text, fontSize: 14 }]}>إلغاء</Text>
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
  container: {
    flex: 1,
    minHeight: '100%',
  },
  backgroundImage: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.15,
  },
  splashContainer: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#0A0E1A',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
  },
  splashBg: {
    ...StyleSheet.absoluteFillObject,
  },
  splashGlow: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'radial-gradient(ellipse 60% 50% at 50% 50%, rgba(123,108,246,0.15) 0%, transparent 70%)',
  },
  splashContent: {
    alignItems: 'center',
    gap: 24,
  },
  logoImage: {
    width: 200,
    height: 80,
  },
  shimmerBar: {
    width: 120,
    height: 2,
    backgroundColor: '#7B6CF6',
    borderRadius: 1,
  },
  splashQuote: {
    color: 'rgba(165,180,252,0.9)',
    fontSize: 16,
    letterSpacing: 1,
    paddingHorizontal: 20,
  },
  splashDots: {
    position: 'absolute',
    bottom: 60,
    flexDirection: 'row',
    gap: 8,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 16,

  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  headerLogo: {
    width: 80,
    height: 30,
  },
  headerMiddle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  pointsBadge: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  dayCards: {
    paddingBottom: 12,
  },
  todayButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
  },
  timeline: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  dateRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  bottomSheet: {
    width: '100%',
    maxWidth: 480,
    marginHorizontal: 'auto',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 32,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 16,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '600',
  },
  input: {
    width: '100%',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 14,
  },
  pointsInput: {
    width: 80,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    fontSize: 14,
  },
  primaryButton: {
    width: '100%',
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#7B6CF6',
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  confirmDialog: {
    margin: 24,
    padding: 24,
    borderRadius: 16,
    maxWidth: 340,
    width: '100%',
  },
  confirmText: {
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 20,
  },
  deleteButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#EF4444',
    alignItems: 'center',
  },
  deleteButtonText: {
    color: '#fff',
    fontSize: 14,
  },
  cancelButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
});
