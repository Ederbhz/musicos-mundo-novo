# Músicos Mundo Novo

Aplicação web responsiva para organizar eventos, escalar músicos e receber confirmações. A interface é estática e pode ser publicada no GitHub Pages; autenticação e dados compartilhados ficam no Supabase.

## Funcionalidades iniciais

- Cadastro e acesso de músicos por e-mail.
- Perfil com nome e instrumento/função.
- Agenda compartilhada de eventos.
- Criação de eventos e montagem da escala pela coordenação.
- Confirmação ou recusa de presença pelo músico.
- Layout adaptado para celular e computador.

## Configuração do Supabase

1. Crie um projeto no Supabase.
2. No SQL Editor, execute `supabase/schema.sql`.
3. Em **Authentication > URL Configuration**, configure a URL local e a URL publicada no GitHub Pages.
4. Copie a Project URL e a chave **anon/public** para `config.js`.
5. Nunca coloque a chave `service_role` no site.
6. Cadastre uma conta de coordenação pela tela inicial. No SQL Editor, promova a conta:

   ```sql
   update public.profiles
   set role = 'coordinator', approved_at = now()
   where id = (
     select id
     from auth.users
     where email = 'seu-email@exemplo.com'
   );
   ```

7. Cadastros feitos pela tela recebem o papel de músico e ficam pendentes. A coordenação libera o acesso na lista **Músicos cadastrados**; somente músicos aprovados podem consultar a agenda.

O banco usa Row Level Security (RLS): usuários autenticados consultam a agenda; apenas coordenadores alteram eventos e escalas; cada músico só pode responder à própria escala. A chave anon/public é visível no navegador e não substitui as políticas do banco.

## Publicar no GitHub Pages

1. Envie os arquivos deste projeto para a raiz da branch `main` do novo repositório.
2. No GitHub, abra **Settings > Pages**.
3. Em **Build and deployment**, selecione **Deploy from a branch**, `main` e `/ (root)`.
4. Adicione a URL publicada às URLs permitidas no Supabase.

## Rodar localmente

Na pasta do projeto, rode:

```powershell
python -m http.server 5500
```

Abra `http://localhost:5500`. O acesso e a agenda só funcionarão depois da configuração do Supabase.

## Próximos ajustes de produto

Configurar os tipos de evento e funções da equipe, além do fluxo de convite/aprovação de novos músicos, conforme a rotina da Comunidade Mundo Novo.
