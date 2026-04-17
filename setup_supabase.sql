-- Таблица классов
CREATE TABLE classes (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL UNIQUE,
  created_at timestamptz DEFAULT now()
);

-- Добавить классы
INSERT INTO classes (name) VALUES 
  ('5А'), ('5Б'), ('5В'),
  ('6А'), ('6Б'), ('6В'),
  ('7А'), ('7Б'), ('7В'),
  ('8А'), ('8Б'), ('8В'),
  ('9А'), ('9Б'), ('9В'),
  ('10А'), ('10Б'), ('10В'),
  ('11А'), ('11Б'), ('11В');

-- Таблица пользователей (привязка к классу)
CREATE TABLE users (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password text NOT NULL, -- В продакшене нужен хэш, но пока для совместимости оставляем как есть.
  role text NOT NULL CHECK (role IN ('student', 'teacher', 'parent')),
  class_id uuid REFERENCES classes(id) ON DELETE SET NULL,
  coins integer DEFAULT 100,
  created_at timestamptz DEFAULT now()
);

-- Таблица связи Родитель -> Ученик
CREATE TABLE parent_student_links (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  parent_id uuid REFERENCES users(id) ON DELETE CASCADE,
  student_id uuid REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  UNIQUE(parent_id, student_id)
);

-- Таблица достижений (Портфолио) в облаке
CREATE TABLE achievements (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  category text NOT NULL,
  level text NOT NULL,
  year text NOT NULL,
  student_class text,
  place text,
  skills text,
  image_url text, -- Ссылка на Supabase Storage
  image_data text, -- Для обратной совместимости Base64
  created_at timestamptz DEFAULT now()
);

-- Таблица ДЗ отправленных учениками
CREATE TABLE homework_submissions (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  student_id uuid REFERENCES users(id) ON DELETE CASCADE,
  teacher_id uuid REFERENCES users(id) ON DELETE SET NULL,
  subject text NOT NULL,
  topic text,
  image_data text, -- Base64
  file_url text,   -- Supabase Storage
  ocr_text text,
  status text DEFAULT 'Новое' CHECK (status IN ('Новое', 'Teacher_Verified')),
  score integer,
  scale integer DEFAULT 5,
  verdict text,
  comment text,
  advice text,
  appealed boolean DEFAULT false,
  checked_by_teacher boolean DEFAULT false,
  seen_by_student boolean DEFAULT false,
  ai_analyzed boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
);

-- Таблица заданий, разосланных учителем
CREATE TABLE teacher_assignments (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  teacher_id uuid REFERENCES users(id) ON DELETE SET NULL,
  teacher_name text NOT NULL,
  class_id uuid REFERENCES classes(id) ON DELETE CASCADE,
  subject text NOT NULL,
  topic text NOT NULL,
  content text NOT NULL,
  deadline date,
  file_data text, -- Base64
  file_url text,  -- Supabase Storage
  file_mime text,
  created_at timestamptz DEFAULT now()
);

-- Состояние задания (назначено ли ученику, выполнил ли он его)
CREATE TABLE student_task_status (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  assignment_id uuid REFERENCES teacher_assignments(id) ON DELETE CASCADE,
  student_id uuid REFERENCES users(id) ON DELETE CASCADE,
  status text DEFAULT 'assigned' CHECK (status IN ('assigned', 'completed')),
  assigned_at timestamptz DEFAULT now(),
  UNIQUE(assignment_id, student_id)
);

-- Настройки RLS
ALTER TABLE classes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read classes" ON classes FOR SELECT USING (true);
CREATE POLICY "Public insert classes" ON classes FOR INSERT WITH CHECK (true);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read users" ON users FOR SELECT USING (true);
CREATE POLICY "Public insert users" ON users FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update users" ON users FOR UPDATE USING (true);

ALTER TABLE parent_student_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read links" ON parent_student_links FOR SELECT USING (true);
CREATE POLICY "Public insert links" ON parent_student_links FOR INSERT WITH CHECK (true);

ALTER TABLE achievements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read achievements" ON achievements FOR SELECT USING (true);
CREATE POLICY "Public insert achievements" ON achievements FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update achievements" ON achievements FOR UPDATE USING (true);
CREATE POLICY "Public delete achievements" ON achievements FOR DELETE USING (true);

ALTER TABLE homework_submissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read all" ON homework_submissions FOR SELECT USING (true);
CREATE POLICY "Public insert all" ON homework_submissions FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update all" ON homework_submissions FOR UPDATE USING (true);

ALTER TABLE teacher_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read assignments" ON teacher_assignments FOR SELECT USING (true);
CREATE POLICY "Public insert assignments" ON teacher_assignments FOR INSERT WITH CHECK (true);

ALTER TABLE student_task_status ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read task status" ON student_task_status FOR SELECT USING (true);
CREATE POLICY "Public insert task status" ON student_task_status FOR INSERT WITH CHECK (true);
CREATE POLICY "Public update task status" ON student_task_status FOR UPDATE USING (true);
