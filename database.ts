import * as SQLite from 'expo-sqlite';

let db: SQLite.SQLiteDatabase | null = null;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!db) {
    db = await SQLite.openDatabaseAsync('adomha.db');
  }
  return db;
}

export async function initDatabase(): Promise<void> {
  const database = await getDatabase();
  
  await database.execAsync(`
    CREATE TABLE IF NOT EXISTS daily_summary (
      date TEXT PRIMARY KEY,
      total_points INTEGER DEFAULT 0,
      prayers_completed INTEGER DEFAULT 0,
      sunnah_completed INTEGER DEFAULT 0,
      tasks_completed INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS task_status (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      checkpoint_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      done INTEGER DEFAULT 0,
      checklist_done TEXT DEFAULT '{}'
    );

    CREATE TABLE IF NOT EXISTS prayer_times_cache (
      id TEXT PRIMARY KEY,
      date TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      fajr TEXT, sunrise TEXT, dhuhr TEXT,
      asr TEXT, maghrib TEXT, isha TEXT
    );

    CREATE TABLE IF NOT EXISTS custom_checkpoints (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      time TEXT NOT NULL,
      color TEXT NOT NULL,
      icon TEXT NOT NULL,
      repeat_type TEXT NOT NULL,
      repeat_days TEXT DEFAULT '[]',
      notify INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS custom_tasks (
      id TEXT PRIMARY KEY,
      checkpoint_id TEXT NOT NULL,
      name TEXT NOT NULL,
      points INTEGER DEFAULT 5,
      icon TEXT NOT NULL,
      color TEXT NOT NULL,
      repeat_type TEXT NOT NULL,
      repeat_days TEXT DEFAULT '[]',
      notify INTEGER DEFAULT 0,
      has_checklist INTEGER DEFAULT 0,
      checklist TEXT DEFAULT '[]'
    );
  `);
}

// Task Status Functions
export async function saveTaskStatus(
  date: string,
  checkpointId: string,
  taskId: string,
  done: boolean,
  checklistDone: Record<string, boolean>
): Promise<void> {
  const database = await getDatabase();
  const id = `${date}_${checkpointId}_${taskId}`;
  const checklistDoneJson = JSON.stringify(checklistDone);
  
  await database.runAsync(
    `INSERT OR REPLACE INTO task_status (id, date, checkpoint_id, task_id, done, checklist_done) 
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, date, checkpointId, taskId, done ? 1 : 0, checklistDoneJson]
  );
}

export async function loadTaskStatusForDate(date: string): Promise<Array<{
  id: string;
  date: string;
  checkpoint_id: string;
  task_id: string;
  done: boolean;
  checklist_done: Record<string, boolean>;
}>> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<{
    id: string;
    date: string;
    checkpoint_id: string;
    task_id: string;
    done: number;
    checklist_done: string;
  }>('SELECT * FROM task_status WHERE date = ?', [date]);
  
  return rows.map(row => ({
    ...row,
    done: row.done === 1,
    checklist_done: JSON.parse(row.checklist_done || '{}')
  }));
}

// Daily Summary Functions
export async function saveDailySummary(
  date: string,
  points: number,
  prayers: number,
  sunnah: number,
  tasks: number
): Promise<void> {
  const database = await getDatabase();
  
  await database.runAsync(
    `INSERT OR REPLACE INTO daily_summary (date, total_points, prayers_completed, sunnah_completed, tasks_completed) 
     VALUES (?, ?, ?, ?, ?)`,
    [date, points, prayers, sunnah, tasks]
  );
}

export async function loadDailySummary(date: string): Promise<{
  date: string;
  total_points: number;
  prayers_completed: number;
  sunnah_completed: number;
  tasks_completed: number;
} | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<{
    date: string;
    total_points: number;
    prayers_completed: number;
    sunnah_completed: number;
    tasks_completed: number;
  }>('SELECT * FROM daily_summary WHERE date = ?', [date]);
  
  return row || null;
}

// Prayer Times Cache Functions
export async function savePrayerTimes(
  date: string,
  lat: number,
  lng: number,
  times: {
    fajr: string;
    sunrise: string;
    dhuhr: string;
    asr: string;
    maghrib: string;
    isha: string;
  }
): Promise<void> {
  const database = await getDatabase();
  const id = `${date}_${lat}_${lng}`;
  
  await database.runAsync(
    `INSERT OR REPLACE INTO prayer_times_cache (id, date, latitude, longitude, fajr, sunrise, dhuhr, asr, maghrib, isha) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, date, lat, lng, times.fajr, times.sunrise, times.dhuhr, times.asr, times.maghrib, times.isha]
  );
}

export async function getPrayerTimesForDate(
  date: string,
  lat: number,
  lng: number
): Promise<{
  id: string;
  date: string;
  latitude: number;
  longitude: number;
  fajr: string;
  sunrise: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
} | null> {
  const database = await getDatabase();
  const id = `${date}_${lat}_${lng}`;
  const row = await database.getFirstAsync<{
    id: string;
    date: string;
    latitude: number;
    longitude: number;
    fajr: string;
    sunrise: string;
    dhuhr: string;
    asr: string;
    maghrib: string;
    isha: string;
  }>('SELECT * FROM prayer_times_cache WHERE id = ?', [id]);
  
  return row || null;
}

// Custom Checkpoint Functions
export interface CustomCheckpoint {
  id: string;
  name: string;
  time: string;
  color: string;
  icon: string;
  repeat_type: string;
  repeat_days: string;
  notify: number;
}

export async function saveCustomCheckpoint(checkpoint: CustomCheckpoint): Promise<void> {
  const database = await getDatabase();
  
  await database.runAsync(
    `INSERT OR REPLACE INTO custom_checkpoints (id, name, time, color, icon, repeat_type, repeat_days, notify) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [checkpoint.id, checkpoint.name, checkpoint.time, checkpoint.color, checkpoint.icon, 
     checkpoint.repeat_type, checkpoint.repeat_days, checkpoint.notify]
  );
}

export async function loadCustomCheckpoints(): Promise<CustomCheckpoint[]> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<CustomCheckpoint>('SELECT * FROM custom_checkpoints');
  return rows;
}

export async function deleteCustomCheckpoint(id: string): Promise<void> {
  const database = await getDatabase();
  await database.runAsync('DELETE FROM custom_checkpoints WHERE id = ?', [id]);
  // Also delete associated custom tasks
  await database.runAsync('DELETE FROM custom_tasks WHERE checkpoint_id = ?', [id]);
}

// Custom Task Functions
export interface CustomTask {
  id: string;
  checkpoint_id: string;
  name: string;
  points: number;
  icon: string;
  color: string;
  repeat_type: string;
  repeat_days: string;
  notify: number;
  has_checklist: number;
  checklist: string;
}

export async function saveCustomTask(task: CustomTask): Promise<void> {
  const database = await getDatabase();
  
  await database.runAsync(
    `INSERT OR REPLACE INTO custom_tasks (id, checkpoint_id, name, points, icon, color, repeat_type, repeat_days, notify, has_checklist, checklist) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [task.id, task.checkpoint_id, task.name, task.points, task.icon, task.color,
     task.repeat_type, task.repeat_days, task.notify, task.has_checklist, task.checklist]
  );
}

export async function loadCustomTasksForCheckpoint(checkpointId: string): Promise<CustomTask[]> {
  const database = await getDatabase();
  const rows = await database.getAllAsync<CustomTask>(
    'SELECT * FROM custom_tasks WHERE checkpoint_id = ?',
    [checkpointId]
  );
  return rows;
}

export async function deleteCustomTask(id: string): Promise<void> {
  const database = await getDatabase();
  await database.runAsync('DELETE FROM custom_tasks WHERE id = ?', [id]);
}
