-- Mais funções no cadastro das pessoas (Ministro, Pastor, Violino, Iluminação...).
-- São funções de escala: não mudam permissões. Não apaga registros e pode ser rodado de novo.

alter table public.members drop constraint if exists members_instruments_check;
alter table public.members add constraint members_instruments_check check (
  instruments <@ array[
    'Vocal Líder', 'Backing Vocal', 'Violão', 'Guitarra', 'Teclado / Piano', 'Baixo', 'Bateria',
    'Percussão', 'Saxofone', 'Violino', 'Flauta', 'Trompete', 'Mesa de Som (Áudio)', 'Transmissão / Live',
    'Projeção / Mídia', 'Iluminação', 'Fotografia', 'Vídeo', 'Ministro', 'Líder', 'Pastor',
    'Coordenador Musical'
  ]::text[]
);

-- O app pergunta por esta função para saber se pode oferecer as funções novas.
create or replace function public.has_extra_functions() returns boolean
language sql immutable set search_path = '' as $$ select true $$;
revoke execute on function public.has_extra_functions() from public, anon;
grant execute on function public.has_extra_functions() to authenticated;
