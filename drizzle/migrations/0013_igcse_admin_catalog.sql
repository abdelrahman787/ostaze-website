CREATE TABLE public.igcse_subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name_en text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.igcse_subjects TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.igcse_subjects TO authenticated;
GRANT ALL ON public.igcse_subjects TO service_role;
ALTER TABLE public.igcse_subjects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read IGCSE subjects" ON public.igcse_subjects FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Admins insert IGCSE subjects" ON public.igcse_subjects FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins update IGCSE subjects" ON public.igcse_subjects FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins delete IGCSE subjects" ON public.igcse_subjects FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.igcse_courses (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text NOT NULL,
  title_ar text,
  subject_id uuid NOT NULL REFERENCES public.igcse_subjects(id) ON DELETE RESTRICT,
  board text NOT NULL DEFAULT 'Cambridge',
  price_egp numeric NOT NULL DEFAULT 0 CHECK (price_egp >= 0),
  start_date date,
  teacher_id uuid,
  topics text[] NOT NULL DEFAULT '{}',
  is_published boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.igcse_courses TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.igcse_courses TO authenticated;
GRANT ALL ON public.igcse_courses TO service_role;
ALTER TABLE public.igcse_courses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can read published IGCSE courses" ON public.igcse_courses FOR SELECT TO anon, authenticated USING (is_published OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins insert IGCSE courses" ON public.igcse_courses FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins update IGCSE courses" ON public.igcse_courses FOR UPDATE TO authenticated USING (public.has_role(auth.uid(), 'admin')) WITH CHECK (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins delete IGCSE courses" ON public.igcse_courses FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));
CREATE TRIGGER igcse_courses_touch BEFORE UPDATE ON public.igcse_courses FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.igcse_subjects (name_en, name_ar, sort_order) VALUES
('Accounting','المحاسبة',1),('Arabic','اللغة العربية',2),('Biology','الأحياء',3),('Business','إدارة الأعمال',4),('Chemistry','الكيمياء',5),('Combined Science','العلوم المتكاملة',6),('CS','علوم الحاسب',7),('Economics','الاقتصاد',8),('English','اللغة الإنجليزية',9),('English Checkpoint','English Checkpoint',10),('Environmental','الإدارة البيئية',11),('ICT','تكنولوجيا المعلومات',12),('Math','الرياضيات',13),('Physics','الفيزياء',14),('Psychology','علم النفس',15),('Sociology','علم الاجتماع',16),('Speaking','المحادثة',17);

INSERT INTO public.igcse_courses (id, title, subject_id, board, price_egp, start_date, topics, sort_order)
SELECT v.id, v.title, s.id, v.board, v.price, DATE '2026-10-01', v.topics, v.ord
FROM (VALUES
('physics-as-cambridge','Physics AS Cambridge','Physics','Cambridge',20000,ARRAY['Motion','Forces and Pressure'],1),
('physics-ol-edexcel','Physics OL Edexcel','Physics','Edexcel',19000,ARRAY['Motion','Forces and Pressure'],2),
('physics-ol-cambridge','Physics OL Cambridge','Physics','Cambridge',19000,ARRAY['Motion','Forces and Pressure'],3),
('physics-ol-0972-0625','Physics O Level Cambridge (0972 / 0625)','Physics','Cambridge',18500,ARRAY['Motion','Forces and Pressure'],4),
('english-checkpoint','English Checkpoint','English Checkpoint','Cambridge',17500,ARRAY['Reading','Writing'],5),
('combined-bio-part','Combined Science (Biology part)','Biology','Cambridge',6500,ARRAY['Characteristics of Living Organisms','Cell Structure'],6),
('cambridge-biology-ol','Cambridge Biology OL','Biology','Cambridge',18000,ARRAY['Characteristics of Living Organisms','Cell Structure'],7),
('biology-core-cambridge','Biology Core Cambridge','Biology','Cambridge',12500,ARRAY['Characteristics of Living Organisms','Cell Structure'],8),
('chemistry-ol-0971','OL Chemistry Cambridge 0971','Chemistry','Cambridge',17000,ARRAY['States of Matter','Atoms, Elements and Compounds'],9),
('biology-core','Biology Core','Biology','Cambridge',18000,ARRAY['Characteristics of Living Organisms','Cell Structure'],10),
('biology-ol-cambridge-1','Biology OL Cambridge','Biology','Cambridge',18000,ARRAY['Characteristics of Living Organisms','Cell Structure'],11),
('biology-ol-cambridge-2','Biology OL Cambridge — Intensive','Biology','Cambridge',16500,ARRAY['Characteristics of Living Organisms','Cell Structure'],12),
('combined-science-full','Combined Science (Biology, Chemistry & Physics)','Combined Science','Cambridge',13000,ARRAY['Cells and Organisms','States of Matter'],13),
('environmental-management','Environmental Management','Environmental','Cambridge',19000,ARRAY['Rocks and Minerals','Energy and the Environment'],14),
('economics','Economics','Economics','Cambridge',18000,ARRAY['The Basic Economic Problem','Allocation of Resources'],15),
('business-studies','Business Studies','Business','Cambridge',19000,ARRAY['Understanding Business Activity','People in Business'],16),
('math-ol-edexcel-2027','Math OL Edexcel June 2027','Math','Edexcel',18000,ARRAY['Number','Algebra Basics'],17),
('ict','ICT','ICT','Cambridge',17000,ARRAY['Types and Components of Computer Systems','Input and Output Devices'],18),
('cs','Computer Science','CS','Cambridge',17000,ARRAY['Data Representation','Algorithm Design'],19),
('psychology-oxfordaqa','Psychology Oxford AQA','Psychology','Oxford AQA',17000,ARRAY['Research Methods','Memory'],20),
('english-oxford-aqa-2027','English Oxford AQA 2027','English','Oxford AQA',19500,ARRAY['Reading Skills','Directed Writing'],21),
('accounting','Accounting','Accounting','Cambridge',17000,ARRAY['Introduction to Accounting','Double-Entry Bookkeeping'],22),
('arabic','Arabic First Language','Arabic','Cambridge',15000,ARRAY['Reading Comprehension','Writing Skills'],23)
) AS v(id, title, subj, board, price, topics, ord)
JOIN public.igcse_subjects s ON s.name_en = v.subj;