-- Forked AI: larger file uploads.
-- Raises the per-file limit of the existing PRIVATE bucket "chat-files" from 25 MB to 50 MB (the Supabase free-plan ceiling).
-- Large files are uploaded by the browser into the user's own folder and read back by the backend with the user's own token.
--
-- Nothing else changes: no tables, no columns, no policies. The existing Row Level Security policies on storage.objects
-- (users can read / write / delete only the folder named after their own user id) keep protecting every file. Existing data is untouched.
-- Safe to run more than once.

update storage.buckets
set file_size_limit = 52428800   -- 50 MB
where id = 'chat-files';

-- To undo:  update storage.buckets set file_size_limit = 26214400 where id = 'chat-files';
--
-- Also check in the Supabase Dashboard → Storage → Settings that the project-wide "Global file size limit" is at least 50 MB
-- (the free plan allows up to 50 MB).
