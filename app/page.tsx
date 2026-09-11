'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  BookOpen, CalendarDays, Check, ChevronRight, Clock3, Database,
  Download, FileText, GraduationCap, HardDrive, HelpCircle, Plus, Search,
  Pencil, Trash2, Upload, UserPlus, Users, Wifi, WifiOff,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';

type Student = {
  id: string; name: string; schoolYear: string; subjects: string;
  nextLesson: string; note: string; color: string;
};

type LessonRecord = {
  id: string; studentId: string; date: string; duration: number; subject: string;
  topic: string; content: string; understanding: number; homework: string | string[]; nextGoal: string;
};

type View = 'home' | 'records' | 'backup' | 'help';

const COLORS = ['#d46a49', '#547b6a', '#7a6d9f', '#b58a42', '#477a8c', '#a75e70'];

const sampleStudents: Student[] = [
  { id: 's1', name: '高橋 美咲', schoolYear: '高校2年', subjects: '数学', nextLesson: '2026-09-12T18:00', note: '志望校：国公立理系。数列と確率を重点対策。', color: '#d46a49' },
  { id: 's2', name: '佐々木 蒼', schoolYear: '中学3年', subjects: '英語', nextLesson: '2026-09-13T17:30', note: '長文読解の時間配分を練習中。', color: '#547b6a' },
  { id: 's3', name: '伊藤 結衣', schoolYear: '高校1年', subjects: '物理', nextLesson: '2026-09-15T19:00', note: '公式の意味を図で確認すると定着しやすい。', color: '#7a6d9f' },
];

const sampleRecords: LessonRecord[] = [
  { id: 'r1', studentId: 's1', date: '2026-09-10', duration: 90, subject: '数学', topic: '数列の演習', content: '群数列と漸化式の応用問題。式の規則は自分で見つけられた。', understanding: 4, homework: '問題集 p.48〜51', nextGoal: '階差数列の応用を复習' },
  { id: 'r2', studentId: 's2', date: '2026-09-09', duration: 60, subject: '英語', topic: '関係代名詞', content: 'who / which / that の使い分けと文の組み立てを確認。', understanding: 3, homework: 'ワーク p.72〜73', nextGoal: '主格と目的格の見分け' },
  { id: 'r3', studentId: 's3', date: '2026-09-07', duration: 90, subject: '物理', topic: '運動方程式', content: '斜面上の運動を力の図に分解して立式。', understanding: 4, homework: '例題 16〜18', nextGoal: '摩擦力がある場合の立式' },
];

const formatDate = (value: string) => {
  if (!value) return '未定';
  const date = new Date(value);
  const options: Intl.DateTimeFormatOptions = { month: 'numeric', day: 'numeric', weekday: 'short' };
  if (value.includes('T')) { options.hour = '2-digit'; options.minute = '2-digit'; }
  return new Intl.DateTimeFormat('ja-JP', options).format(date);
};

const formatDateTime = (value: string) => {
  if (!value) return '未定';
  const date = new Date(value);
  return new Intl.DateTimeFormat('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date);
};

const makeId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const getHomeworkItems = (homework: LessonRecord['homework']) => {
  if (Array.isArray(homework)) return homework.filter((item) => item.trim());
  return homework?.trim() ? [homework.trim()] : [];
};

export default function Home() {
  const [students, setStudents] = useState<Student[]>(sampleStudents);
  const [records, setRecords] = useState<LessonRecord[]>(sampleRecords);
  const [view, setView] = useState<View>('home');
  const [search, setSearch] = useState('');
  const [recordSearch, setRecordSearch] = useState('');
  const [studentDialog, setStudentDialog] = useState(false);
  const [recordDialog, setRecordDialog] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [studentToDelete, setStudentToDelete] = useState<Student | null>(null);
  const [editingRecord, setEditingRecord] = useState<LessonRecord | null>(null);
  const [recordStudentId, setRecordStudentId] = useState('');
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(true);
  const [notice, setNotice] = useState('');
  const importRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const savedStudents = localStorage.getItem('manabi-students-v1');
      const savedRecords = localStorage.getItem('manabi-records-v1');
      if (savedStudents) setStudents(JSON.parse(savedStudents));
      if (savedRecords) setRecords(JSON.parse(savedRecords));
    } catch { setNotice('保存データの読み込みに失敗しました'); }
    setOnline(navigator.onLine);
    setReady(true);
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    return () => { window.removeEventListener('online', updateOnline); window.removeEventListener('offline', updateOnline); };
  }, []);

  useEffect(() => { if (ready) localStorage.setItem('manabi-students-v1', JSON.stringify(students)); }, [students, ready]);
  useEffect(() => { if (ready) localStorage.setItem('manabi-records-v1', JSON.stringify(records)); }, [records, ready]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    type ToolContext = { registerTool?: (tool: unknown, options?: { signal?: AbortSignal }) => void | Promise<void> };
    const context = (document as Document & { modelContext?: ToolContext }).modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    const register = (tool: unknown) => Promise.resolve(context.registerTool?.(tool, { signal: lifecycle.signal })).catch(() => undefined);
    void register({
      name: 'create_student', title: '生徒を登録', description: '個別指導の生徒をこの端末内に登録します。',
      inputSchema: { type: 'object', properties: { name: { type: 'string' }, schoolYear: { type: 'string' }, subjects: { type: 'string' } }, required: ['name', 'schoolYear', 'subjects'], additionalProperties: false },
      annotations: { readOnlyHint: false, untrustedContentHint: false },
      execute(input: unknown) {
        const value = input as { name?: string; schoolYear?: string; subjects?: string };
        if (!value.name?.trim() || !value.schoolYear?.trim() || !value.subjects?.trim()) throw new Error('名前、学年、科目は必須です');
        const student: Student = { id: makeId('s'), name: value.name.trim(), schoolYear: value.schoolYear.trim(), subjects: value.subjects.trim(), nextLesson: '', note: '', color: COLORS[Date.now() % COLORS.length] };
        setStudents((current) => [...current, student]); setNotice(`${student.name}さんを登録しました`);
        return { id: student.id, name: student.name, status: 'created' };
      },
    });
    void register({
      name: 'create_instruction_record', title: '指導記録を作成', description: '生徒IDと授業内容から新しい指導記録をこの端末内に作成します。',
      inputSchema: { type: 'object', properties: { studentId: { type: 'string' }, date: { type: 'string' }, duration: { type: 'number' }, subject: { type: 'string' }, topic: { type: 'string' }, content: { type: 'string' }, understanding: { type: 'number', minimum: 1, maximum: 5 } }, required: ['studentId', 'date', 'duration', 'subject', 'topic'], additionalProperties: false },
      annotations: { readOnlyHint: false, untrustedContentHint: false },
      execute(input: unknown) {
        const value = input as Partial<LessonRecord>;
        if (!value.studentId || !value.date || !value.subject || !value.topic || !Number.isFinite(value.duration)) throw new Error('必須項目が不足しています');
        const item: LessonRecord = { id: makeId('r'), studentId: value.studentId, date: value.date, duration: Number(value.duration), subject: value.subject, topic: value.topic, content: value.content ?? '', understanding: value.understanding ?? 3, homework: [], nextGoal: '' };
        setRecords((current) => [item, ...current]); setNotice('指導記録を保存しました');
        return { id: item.id, status: 'created' };
      },
    });
    void register({
      name: 'get_local_summary', title: '指導状況を確認', description: 'この端末内の生徒数と指導記録数を返します。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true, untrustedContentHint: false },
      execute() { return { studentCount: students.length, recordCount: records.length }; },
    });
    return () => lifecycle.abort();
  }, [students.length, records.length]);

  const today = ready ? new Date() : new Date('2026-09-11T12:00:00Z');
  const todayKey = ready ? new Intl.DateTimeFormat('sv-SE').format(today) : '2026-09-11';
  const monthKey = todayKey.slice(0, 7);
  const todayLessons = students.filter((student) => student.nextLesson.startsWith(todayKey));
  const monthMinutes = records.filter((record) => record.date.startsWith(monthKey)).reduce((sum, record) => sum + record.duration, 0);
  const recentRecords = [...records].sort((a, b) => b.date.localeCompare(a.date));
  const filteredStudents = students.filter((student) => `${student.name} ${student.schoolYear} ${student.subjects}`.toLowerCase().includes(search.toLowerCase()));
  const filteredRecords = recentRecords.filter((record) => {
    const student = students.find((item) => item.id === record.studentId);
    return `${record.topic} ${record.subject} ${student?.name ?? ''}`.toLowerCase().includes(recordSearch.toLowerCase());
  });

  function addStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const student: Student = {
      id: makeId('s'), name: String(form.get('name')).trim(), schoolYear: String(form.get('schoolYear')).trim(),
      subjects: String(form.get('subjects')).trim(), nextLesson: String(form.get('nextLesson')),
      note: String(form.get('note')).trim(), color: COLORS[students.length % COLORS.length],
    };
    if (!student.name || !student.schoolYear || !student.subjects) return;
    setStudents((current) => [...current, student]); setStudentDialog(false); setNotice(`${student.name}さんを登録しました`);
  }

  function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const item: LessonRecord = {
      id: editingRecord?.id ?? makeId('r'), studentId: String(form.get('studentId')), date: String(form.get('date')),
      duration: Number(form.get('duration')), subject: String(form.get('subject')).trim(), topic: String(form.get('topic')).trim(),
      content: String(form.get('content')).trim(), understanding: Number(form.get('understanding')),
      homework: form.getAll('homework').map((value) => String(value).trim()).filter(Boolean), nextGoal: String(form.get('nextGoal')).trim(),
    };
    if (!item.studentId || !item.date || !item.subject || !item.topic) return;
    setRecords((current) => editingRecord ? current.map((record) => record.id === item.id ? item : record) : [item, ...current]);
    setRecordDialog(false); setRecordStudentId(''); setEditingRecord(null);
    setNotice(editingRecord ? '指導記録を更新しました' : '指導記録を保存しました');
  }

  function openRecord(studentId = '', record: LessonRecord | null = null) {
    setRecordStudentId(studentId); setEditingRecord(record); setRecordDialog(true);
  }

  function deleteStudent() {
    if (!studentToDelete) return;
    const studentName = studentToDelete.name;
    setStudents((current) => current.filter((student) => student.id !== studentToDelete.id));
    setRecords((current) => current.filter((record) => record.studentId !== studentToDelete.id));
    setStudentToDelete(null);
    setNotice(`${studentName}さんと関連する指導記録を削除しました`);
  }

  function exportData() {
    const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), students, records }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = url; link.download = `manabi-note-${todayKey}.json`; link.click(); URL.revokeObjectURL(url); setNotice('バックアップを保存しました');
  }

  async function importData(file?: File) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()) as { students?: Student[]; records?: LessonRecord[] };
      if (!Array.isArray(data.students) || !Array.isArray(data.records)) throw new Error();
      setStudents(data.students); setRecords(data.records); setNotice('バックアップを復元しました');
    } catch { setNotice('このファイルは読み込めません'); }
    if (importRef.current) importRef.current.value = '';
  }

  function deleteRecord(id: string) {
    if (!window.confirm('この指導記録を削除しますか？')) return;
    setRecords((current) => current.filter((record) => record.id !== id)); setNotice('指導記録を削除しました');
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <button className="brand-mark" onClick={() => setView('home')} aria-label="ホーム"><GraduationCap size={22} /></button>
        <nav aria-label="メインメニュー">
          <button className={`nav-item ${view === 'home' ? 'active' : ''}`} onClick={() => setView('home')} aria-label="ホーム"><BookOpen size={20} /><span>ホーム</span></button>
          <button className={`nav-item ${view === 'records' ? 'active' : ''}`} onClick={() => setView('records')} aria-label="指導記録"><FileText size={20} /><span>指導記録</span></button>
          <button className={`nav-item ${view === 'backup' ? 'active' : ''}`} onClick={() => setView('backup')} aria-label="バックアップ"><Database size={20} /><span>データ</span></button>
          <button className={`nav-item ${view === 'help' ? 'active' : ''}`} onClick={() => setView('help')} aria-label="使い方"><HelpCircle size={20} /><span>使い方</span></button>
        </nav>
        <div className={`connection ${online ? '' : 'offline'}`} title={online ? 'オンライン' : 'オフライン'}>{online ? <Wifi size={17} /> : <WifiOff size={17} />}<span>{online ? '接続中' : 'オフライン'}</span></div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div><p className="eyebrow">MANABI NOTE</p><h1>{view === 'home' ? '個別指導記録' : view === 'records' ? '指導記録' : view === 'backup' ? 'データ管理' : '使い方'}</h1></div>
          <div className="header-actions">
            <button className="secondary-button" onClick={() => setStudentDialog(true)}><UserPlus size={17} /><span>生徒を追加</span></button>
            <button className="primary-button" onClick={() => openRecord()}><Plus size={18} /><span>指導記録を追加</span></button>
          </div>
        </header>

        {view === 'home' && <>
          <div className="summary-grid">
            <article className="hero-card">
              <div><p className="card-kicker">本日の授業</p><strong className="big-number">{todayLessons.length}</strong><span className="unit">件</span><p className="soft-text">{todayLessons.length ? `次回は ${formatDateTime(todayLessons[0].nextLesson)} です` : '本日の予定はありません'}</p></div>
              <div className="hero-date"><span>{today.toLocaleString('en', { month: 'short' }).toUpperCase()}</span><strong>{today.getDate()}</strong><small>{today.toLocaleString('en', { weekday: 'short' }).toUpperCase()}</small></div>
            </article>
            <article className="metric-card"><Clock3 size={20} /><span>今月の指導時間</span><strong>{(monthMinutes / 60).toFixed(1)}<small> h</small></strong></article>
            <article className="metric-card"><Users size={20} /><span>担当生徒</span><strong>{students.length}<small> 人</small></strong></article>
          </div>

          <div className="content-grid">
            <section className="panel">
              <div className="section-heading"><div><p className="eyebrow">STUDENTS</p><h2>生徒一覧</h2></div><button className="text-button" onClick={() => setStudentDialog(true)}><Plus size={15} /> 生徒を追加</button></div>
              <label className="search-box"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} aria-label="生徒を検索" placeholder="名前・学年・科目で検索" /></label>
              <div className="student-list">
                {filteredStudents.map((student) => (
                  <button className="student-row" key={student.id} onClick={() => setSelectedStudent(student)}>
                    <span className="avatar" style={{ backgroundColor: student.color }}>{student.name.slice(0, 1)}</span>
                    <span className="student-info"><strong>{student.name}</strong><small>{student.schoolYear} ・ {student.subjects}</small></span>
                    <span className="next-date"><small>次回</small>{formatDateTime(student.nextLesson)}</span><ChevronRight size={17} />
                  </button>
                ))}
                {!filteredStudents.length && <div className="empty-state"><Users size={24} /><p>条件に合う生徒がいません</p></div>}
              </div>
            </section>

            <aside className="panel recent-panel">
              <div className="section-heading"><div><p className="eyebrow">RECENT</p><h2>最近の記録</h2></div><button className="text-button" onClick={() => setView('records')}>すべて <ChevronRight size={15} /></button></div>
              <div className="timeline">
                {recentRecords.slice(0, 4).map((record) => <RecordSummary key={record.id} record={record} student={students.find((item) => item.id === record.studentId)} />)}
                {!recentRecords.length && <p className="empty-copy">まだ指導記録がありません。</p>}
              </div>
            </aside>
          </div>
        </>}

        {view === 'records' && <section className="panel records-panel">
          <div className="section-heading"><div><p className="eyebrow">ALL RECORDS</p><h2>{records.length}件の指導記録</h2></div><button className="primary-button compact" onClick={() => openRecord()}><Plus size={16} />追加</button></div>
          <label className="search-box"><Search size={17} /><input value={recordSearch} onChange={(event) => setRecordSearch(event.target.value)} aria-label="指導記録を検索" placeholder="生徒名・単元・科目で検索" /></label>
          <div className="record-grid">
            {filteredRecords.map((record) => {
              const student = students.find((item) => item.id === record.studentId);
              return <article className="record-card" key={record.id}>
                <div className="record-card-top"><span className="subject-chip">{record.subject}</span><time>{formatDate(record.date)} ・ {record.duration}分</time></div>
                <h3>{record.topic}</h3><p className="record-student">{student?.name ?? '削除された生徒'}</p>
                {record.content && <p className="record-content">{record.content}</p>}
                <div className="record-details">
                  <span>理解度 <b>{'●'.repeat(record.understanding)}{'○'.repeat(5 - record.understanding)}</b></span>
                  {getHomeworkItems(record.homework).length > 0 && <span>宿題：{getHomeworkItems(record.homework).join(' ／ ')}</span>}
                  {record.nextGoal && <span>次回：{record.nextGoal}</span>}
                </div>
                <div className="record-actions">
                  <button className="edit-button" onClick={() => openRecord(record.studentId, record)} aria-label={`${record.topic}を編集`}><Pencil size={14} />編集</button>
                  <button className="delete-button" onClick={() => deleteRecord(record.id)} aria-label={`${record.topic}を削除`}><Trash2 size={14} />削除</button>
                </div>
              </article>;
            })}
            {!filteredRecords.length && <div className="empty-state wide"><FileText size={28} /><p>指導記録がまだありません</p><button className="primary-button compact" onClick={() => openRecord()}><Plus size={16} />最初の記録を作る</button></div>}
          </div>
        </section>}

        {view === 'backup' && <section className="backup-grid">
          <article className="panel backup-intro"><div className="backup-icon"><Database size={26} /></div><p className="eyebrow">LOCAL FIRST</p><h2>記録は、あなたの端末内に</h2><p>生徒情報と指導記録は外部サーバーに送信されず、このブラウザ内に保存されます。ブラウザのデータを消去すると記録も消えるため、定期的にバックアップしてください。</p><div className="storage-stats"><span><strong>{students.length}</strong>生徒</span><span><strong>{records.length}</strong>記録</span></div></article>
          <article className="panel backup-actions"><div><Download size={22} /><h3>バックアップを保存</h3><p>全データを1つのJSONファイルとして保存します。</p><button className="primary-button" onClick={exportData}><Download size={16} />ファイルに書き出す</button></div><div className="backup-divider" /><div><Upload size={22} /><h3>バックアップから復元</h3><p>書き出したファイルを読み込み、現在のデータを復元します。</p><input ref={importRef} className="sr-only" type="file" accept="application/json,.json" onChange={(event) => void importData(event.target.files?.[0])} /><button className="secondary-button" onClick={() => importRef.current?.click()}><Upload size={16} />ファイルを選ぶ</button></div></article>
        </section>}

        {view === 'help' && <section className="help-page">
          <article className="panel help-intro">
            <p className="eyebrow">QUICK START</p>
            <h2>基本の使い方</h2>
            <p>生徒を登録し、授業が終わったら指導記録を追加します。すべてのデータはこの端末内に保存されます。</p>
          </article>
          <div className="help-steps">
            <article className="help-card"><span className="step-number">1</span><UserPlus size={22} /><h3>生徒を登録</h3><p>画面右上の「生徒を追加」を押し、名前、学年、科目を入力します。次回授業や目標もメモできます。</p></article>
            <article className="help-card"><span className="step-number">2</span><FileText size={22} /><h3>指導記録を追加</h3><p>生徒と授業日時を選び、科目、単元、理解度を記録します。宿題欄は必要な数だけ追加できます。</p></article>
            <article className="help-card"><span className="step-number">3</span><Search size={22} /><h3>履歴を確認・編集</h3><p>「指導記録」ページで名前や単元を検索できます。各記録の「編集」から内容を変更できます。</p></article>
            <article className="help-card"><span className="step-number">4</span><Database size={22} /><h3>バックアップ</h3><p>「データ」ページでJSONファイルを書き出します。端末の変更時は、そのファイルを読み込むと復元できます。</p></article>
          </div>
          <article className="panel offline-guide">
            <div className="offline-guide-icon"><WifiOff size={24} /></div>
            <div><h3>オフラインで使う</h3><p>通信できる状態で一度このアプリを開いてください。その後は通信がなくても開けます。ブラウザのメニューから「アプリをインストール」または「ホーム画面に追加」を選ぶと、通常のアプリのように起動できます。</p></div>
          </article>
          <article className="data-note"><strong>大切なデータについて</strong><p>ブラウザの閲覧データを消去すると、指導記録も削除されます。定期的にバックアップを書き出してください。</p></article>
        </section>}
      </section>

      <StudentForm open={studentDialog} onOpenChange={setStudentDialog} onSubmit={addStudent} />
      <RecordForm key={`${editingRecord?.id ?? 'new'}-${recordStudentId}`} open={recordDialog} onOpenChange={(open) => { setRecordDialog(open); if (!open) setEditingRecord(null); }} onSubmit={saveRecord} students={students} selectedId={recordStudentId} record={editingRecord} />
      <StudentDetail student={selectedStudent} records={records.filter((record) => record.studentId === selectedStudent?.id)} onClose={() => setSelectedStudent(null)} onAddRecord={(id) => { setSelectedStudent(null); openRecord(id); }} onRequestDelete={(student) => { setSelectedStudent(null); setStudentToDelete(student); }} />
      <AlertDialog open={Boolean(studentToDelete)} onOpenChange={(open) => { if (!open) setStudentToDelete(null); }}>
        <AlertDialogContent className="delete-dialog">
          <AlertDialogHeader><AlertDialogTitle>{studentToDelete?.name}さんを削除しますか？</AlertDialogTitle><AlertDialogDescription>この生徒に紐づく指導記録 {records.filter((record) => record.studentId === studentToDelete?.id).length}件も同時に削除されます。この操作は元に戻せません。</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>キャンセル</AlertDialogCancel><AlertDialogAction variant="destructive" onClick={deleteStudent}>削除する</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {notice && <div className="toast" role="status"><Check size={17} />{notice}</div>}
    </main>
  );
}

function RecordSummary({ record, student }: { record: LessonRecord; student?: Student }) {
  return <article><time>{formatDate(record.date)}</time><strong>{record.topic}</strong><p>{student?.name ?? '削除された生徒'} ・ {record.duration}分</p><span>理解度 {'●'.repeat(record.understanding)}{'○'.repeat(5 - record.understanding)}</span></article>;
}

function StudentForm({ open, onOpenChange, onSubmit }: { open: boolean; onOpenChange: (value: boolean) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="form-dialog"><DialogHeader><DialogTitle>生徒を追加</DialogTitle><DialogDescription>指導に必要な基本情報を登録します。</DialogDescription></DialogHeader><form onSubmit={onSubmit}><FieldGroup className="form-grid"><Field><FieldLabel htmlFor="student-name">生徒名 *</FieldLabel><Input id="student-name" name="name" required autoFocus /></Field><Field><FieldLabel htmlFor="school-year">学年 *</FieldLabel><Input id="school-year" name="schoolYear" placeholder="例：高校2年" required /></Field><Field><FieldLabel htmlFor="subjects">科目 *</FieldLabel><Input id="subjects" name="subjects" placeholder="例：数学・物理" required /></Field><Field><FieldLabel htmlFor="next-lesson">次回授業</FieldLabel><Input id="next-lesson" name="nextLesson" type="datetime-local" /></Field><Field className="full"><FieldLabel htmlFor="student-note">メモ</FieldLabel><Textarea id="student-note" name="note" placeholder="目標、得意・苦手分野など" /></Field></FieldGroup><DialogFooter className="dialog-footer"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>キャンセル</Button><Button type="submit">生徒を登録</Button></DialogFooter></form></DialogContent></Dialog>;
}

function RecordForm({ open, onOpenChange, onSubmit, students, selectedId, record }: { open: boolean; onOpenChange: (value: boolean) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; students: Student[]; selectedId: string; record: LessonRecord | null }) {
  const now = new Date();
  const localNow = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  const recordDate = record?.date ? (record.date.includes('T') ? record.date.slice(0, 16) : `${record.date}T18:00`) : localNow;
  const initialHomework = record ? getHomeworkItems(record.homework) : [];
  const [homeworkRows, setHomeworkRows] = useState<string[]>(initialHomework.length ? initialHomework : ['']);

  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="form-dialog record-form-dialog">
    <DialogHeader><DialogTitle>{record ? '指導記録を編集' : '指導記録を追加'}</DialogTitle><DialogDescription>授業の内容、理解度、次回への引き継ぎを記録します。</DialogDescription></DialogHeader>
    {students.length ? <form onSubmit={onSubmit}><FieldGroup className="form-grid">
      <Field><FieldLabel htmlFor="record-student">生徒 *</FieldLabel><NativeSelect className="w-full" id="record-student" name="studentId" defaultValue={record?.studentId ?? selectedId} required><NativeSelectOption value="" disabled>選択してください</NativeSelectOption>{students.map((student) => <NativeSelectOption value={student.id} key={student.id}>{student.name}</NativeSelectOption>)}</NativeSelect></Field>
      <Field><FieldLabel htmlFor="record-date">授業日時 *</FieldLabel><Input id="record-date" name="date" type="datetime-local" defaultValue={recordDate} required /></Field>
      <Field><FieldLabel htmlFor="record-subject">科目 *</FieldLabel><Input id="record-subject" name="subject" defaultValue={record?.subject ?? ''} required /></Field>
      <Field><FieldLabel htmlFor="duration">授業時間（分）*</FieldLabel><Input id="duration" name="duration" type="number" min="10" step="5" defaultValue={record?.duration ?? 60} required /></Field>
      <Field className="full"><FieldLabel htmlFor="topic">単元・テーマ *</FieldLabel><Input id="topic" name="topic" defaultValue={record?.topic ?? ''} placeholder="例：二次関数の最大・最小" required /></Field>
      <Field className="full"><FieldLabel htmlFor="content">指導内容・生徒の様子</FieldLabel><Textarea id="content" name="content" defaultValue={record?.content ?? ''} className="min-h-24" placeholder="扱った内容、できたこと、つまずきなど" /></Field>
      <Field><FieldLabel htmlFor="understanding">理解度</FieldLabel><NativeSelect className="w-full" id="understanding" name="understanding" defaultValue={String(record?.understanding ?? 3)}>{[1,2,3,4,5].map((number) => <NativeSelectOption value={number} key={number}>{'★'.repeat(number)}{'☆'.repeat(5-number)}</NativeSelectOption>)}</NativeSelect></Field>
      <div className="full homework-fields">
        <div className="homework-heading"><FieldLabel>宿題</FieldLabel><button type="button" className="add-homework-button" onClick={() => setHomeworkRows((current) => [...current, ''])}><Plus size={14} />宿題欄を追加</button></div>
        {homeworkRows.map((homework, index) => <div className="homework-row" key={index}><Input name="homework" value={homework} onChange={(event) => setHomeworkRows((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} aria-label={`宿題 ${index + 1}`} placeholder={`宿題 ${index + 1}`} />{homeworkRows.length > 1 && <button type="button" className="remove-homework-button" onClick={() => setHomeworkRows((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`宿題 ${index + 1}を削除`}><Trash2 size={15} /></button>}</div>)}
      </div>
      <Field className="full"><FieldLabel htmlFor="next-goal">次回の目標・引き継ぎ</FieldLabel><Input id="next-goal" name="nextGoal" defaultValue={record?.nextGoal ?? ''} /></Field>
    </FieldGroup><DialogFooter className="dialog-footer"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>キャンセル</Button><Button type="submit">{record ? '変更を保存' : '記録を保存'}</Button></DialogFooter></form> : <div className="empty-state wide"><Users size={28} /><p>先に生徒を登録してください。</p></div>}
  </DialogContent></Dialog>;
}

function StudentDetail({ student, records, onClose, onAddRecord, onRequestDelete }: { student: Student | null; records: LessonRecord[]; onClose: () => void; onAddRecord: (id: string) => void; onRequestDelete: (student: Student) => void }) {
  return <Dialog open={Boolean(student)} onOpenChange={(open) => { if (!open) onClose(); }}><DialogContent className="student-dialog">{student && <><DialogHeader><div className="student-detail-head"><span className="avatar large" style={{ backgroundColor: student.color }}>{student.name.slice(0, 1)}</span><div><DialogTitle>{student.name}</DialogTitle><DialogDescription>{student.schoolYear} ・ {student.subjects}</DialogDescription></div></div></DialogHeader><div className="student-detail-meta"><div><small>次回授業</small><strong>{formatDateTime(student.nextLesson)}</strong></div><div><small>記録数</small><strong>{records.length}件</strong></div></div>{student.note && <div className="student-note"><small>メモ</small><p>{student.note}</p></div>}<div className="detail-records"><h3>最近の指導</h3>{[...records].sort((a,b) => b.date.localeCompare(a.date)).slice(0,3).map((record) => <RecordSummary key={record.id} record={record} student={student} />)}{!records.length && <p className="empty-copy">まだ記録がありません。</p>}</div><DialogFooter className="dialog-footer student-actions"><Button variant="destructive" onClick={() => onRequestDelete(student)}><Trash2 />生徒を削除</Button><span className="footer-spacer" /><Button variant="outline" onClick={onClose}>閉じる</Button><Button onClick={() => onAddRecord(student.id)}><Plus />この生徒の記録を追加</Button></DialogFooter></>}</DialogContent></Dialog>;
}
