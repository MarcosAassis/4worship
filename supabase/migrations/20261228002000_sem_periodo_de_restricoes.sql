-- 4worship: acaba o período de restrições. Cada pessoa marca ou retira a indisponibilidade quando
-- quiser. Roda depois do arquivo 20261228001900.
-- Não apaga registros e pode ser rodado de novo. Se rodar de novo o 000300, rode este em seguida.

-- Nenhuma data fica trancada. Os períodos já cadastrados ficam guardados, sem efeito.
create or replace function private.date_locked(p_org uuid, p_date date) returns boolean
language sql immutable set search_path = '' as $$
  select false;
$$;
