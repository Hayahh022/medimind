// Private prescription files (SEC-4). Ready for a screen to use; no screen calls it yet.
// Files live in the private "prescriptions" bucket, in the signed-in user's own folder. The app never uses a public link:
// a file is shown only through a signed link that stops working after 60 seconds.
const MMFiles = (() => {
  const BUCKET = 'prescriptions', TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }, MAX = 5 * 1024 * 1024, TTL = 60;
  const uid = async () => { const { data: { session } } = await db.auth.getSession(); if (!session) throw new Error('Please log in first.'); return session.user.id; };   // folder name comes from the verified session, never from input
  const problem = f => !f ? 'Please choose a file.' : !TYPES[f.type] ? 'Please choose a photo (JPG, PNG, WebP) or a PDF.' : f.size > MAX ? 'That file is larger than 5 MB.' : '';
  return {
    problem, TTL,
    async upload(file) {
      const bad = problem(file); if (bad) throw new Error(bad);
      const path = (await uid()) + '/' + crypto.randomUUID() + '.' + TYPES[file.type];     // random name: nothing about the person or medicine in it
      const { error } = await db.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false, cacheControl: '0' });
      if (error) throw new Error(friendly(error) || 'Could not save the file.'); return path;
    },
    async link(path) {                                                                 // short-lived link, created on demand and never stored
      const { data, error } = await db.storage.from(BUCKET).createSignedUrl(path, TTL);
      if (error) throw new Error(friendly(error) || 'Could not open the file.'); return data.signedUrl;
    },
    async remove(path) { const { error } = await db.storage.from(BUCKET).remove([path]); if (error) throw new Error(friendly(error) || 'Could not delete the file.'); }
  };
})();
