const DATABASE = 'notes-custom-artwork';
const STORE = 'images';
let database;
function openDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Image storage is blocked. Close other Notes tabs and try again.'));
    }).catch(error => { database = null; throw error; });
  }
  return database;
}
async function transaction(mode, action) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error || new Error('Image could not be saved.'));
    tx.onerror = () => reject(tx.error || new Error('Image storage is unavailable.'));
  });
}
export const readImage = (theme, slot) => transaction('readonly', store => store.get(`${theme}:${slot}`));
export const writeImage = (theme, slot, blob) => transaction('readwrite', store => store.put(blob, `${theme}:${slot}`));
export const removeImage = (theme, slot) => transaction('readwrite', store => store.delete(`${theme}:${slot}`));
export const clearImages = () => transaction('readwrite', store => store.clear());

export async function validateImage(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPG, PNG or WebP image.');
  if (file.size > 12 * 1024 * 1024) throw new Error('Choose an image smaller than 12 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('Invalid image.');
  } catch {
    throw new Error('This image could not be opened. Try another JPG, PNG or WebP file.');
  } finally {
    URL.revokeObjectURL(url);
  }
  return file;
}
