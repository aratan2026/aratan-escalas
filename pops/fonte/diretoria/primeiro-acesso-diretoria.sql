-- Dá acesso de diretoria a um usuário JÁ criado em Authentication > Users > Add user
-- (o próprio diretor digita e-mail e senha lá; a senha não passa por aqui).
-- Troque o e-mail abaixo e rode no SQL Editor.
insert into public.admins (id, nome)
select id, 'Diretoria' from auth.users where lower(email) = lower('COLOQUE-O-EMAIL-AQUI')
on conflict (id) do nothing;
-- Conferir: deve aparecer o e-mail.
select u.email, a.nome from public.admins a join auth.users u on u.id = a.id;
