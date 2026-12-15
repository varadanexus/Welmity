CREATE TABLE public.todos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title TEXT NOT NULL
);
ALTER TABLE public.todos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.todos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.todos TO anon, authenticated;
CREATE POLICY "Read connection test"
ON public.todos FOR SELECT TO anon, authenticated USING (true);
INSERT INTO public.todos (title) VALUES ('Welmity connection test');;
