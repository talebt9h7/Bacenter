-- WhatsApp queue: every minute the database wakes the site if a message is due (delayed, waiting for morning, or being
-- retried). Nothing is called while the queue is empty. Run once in Supabase, after drizzle/0043_whatsapp.sql and after
-- opening Admin → WhatsApp → Settings once (that creates the job's password, kept in the settings table).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('whatsapp-queue', '* * * * *', $$
  delete from cron.job_run_details where end_time < now() - interval '1 day'; -- keep the job's own log short
  select net.http_post(
    url := 'https://ur-leather.shop/api/cron/whatsapp',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select value->>'workerSecret' from public.settings where key = 'whatsappApi')),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000)
  where exists (select 1 from public.wa_messages m where (status = 'queued' and send_after <= (now() at time zone 'utc') and (campaign_id is null or exists (select 1 from public.wa_campaigns c where c.id = m.campaign_id and c.status = 'sending'))) or (status = 'sending' and claimed_at < (now() at time zone 'utc') - interval '10 minutes'))
     or exists (select 1 from public.wa_campaigns where status = 'scheduled' and send_at <= (now() at time zone 'utc'))
$$);
-- To stop it: select cron.unschedule('whatsapp-queue');
