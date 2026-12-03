(() => {
    const DATABASE_KEY = 'comunidadPractica.database.v1';
    const SESSION_KEY = 'comunidadPractica.session';
    const GUEST_KEY = 'comunidadPractica.guest';
    const LEGACY_POSTS_KEY = 'comunidadPractica.publicaciones';
    const TABLES = new Set(['users', 'posts', 'comments', 'likes', 'applications', 'reports']);

    function createId(prefix) {
        let value;
        if (typeof crypto !== 'undefined' && crypto.randomUUID) {
            value = crypto.randomUUID();
        } else {
            const bytes = crypto.getRandomValues(new Uint8Array(16));
            value = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
        }
        return `${prefix}-${value}`;
    }

    function emptyDatabase() {
        return { version: 1, users: [], posts: [], comments: [], likes: [], applications: [], reports: [] };
    }

    function readDatabase() {
        const raw = localStorage.getItem(DATABASE_KEY);
        if (raw) {
            try {
                const stored = JSON.parse(raw);
                const database = { ...emptyDatabase(), ...stored };
                TABLES.forEach((table) => {
                    if (!Array.isArray(database[table])) database[table] = [];
                });
                return database;
            } catch {
                localStorage.removeItem(DATABASE_KEY);
            }
        }

        const database = emptyDatabase();
        try {
            const legacyPosts = JSON.parse(localStorage.getItem(LEGACY_POSTS_KEY) || '[]');
            if (Array.isArray(legacyPosts)) {
                database.posts = legacyPosts.map((post) => ({
                    id: post.id || createId('post'),
                    authorId: post.authorId || null,
                    author: post.author || 'Nombre de Usuario',
                    text: post.text || '',
                    createdAt: post.createdAt || new Date().toISOString()
                }));
            }
        } catch {
            database.posts = [];
        }

        localStorage.setItem(DATABASE_KEY, JSON.stringify(database));
        return database;
    }

    function writeDatabase(database) {
        localStorage.setItem(DATABASE_KEY, JSON.stringify(database));
    }

    function getTable(database, table) {
        if (!TABLES.has(table)) throw new Error(`Unknown local table: ${table}`);
        return database[table];
    }

    const database = {
        all(table) {
            return [...getTable(readDatabase(), table)];
        },

        find(table, predicate) {
            return getTable(readDatabase(), table).find(predicate) || null;
        },

        insert(table, record) {
            const data = readDatabase();
            const item = {
                id: createId(table.slice(0, -1) || 'record'),
                createdAt: new Date().toISOString(),
                ...record
            };
            getTable(data, table).unshift(item);
            writeDatabase(data);
            return item;
        },

        update(table, id, changes) {
            const data = readDatabase();
            const rows = getTable(data, table);
            const index = rows.findIndex((item) => item.id === id);
            if (index < 0) return null;
            rows[index] = { ...rows[index], ...changes };
            writeDatabase(data);
            return rows[index];
        },

        removeWhere(table, predicate) {
            const data = readDatabase();
            const rows = getTable(data, table);
            const remaining = rows.filter((item) => !predicate(item));
            const removed = rows.length - remaining.length;
            data[table] = remaining;
            writeDatabase(data);
            return removed;
        },

        currentUser() {
            const userId = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
            return userId ? this.find('users', (user) => user.id === userId) : null;
        },

        signIn(userId, remember = true) {
            const persistentStore = remember ? localStorage : sessionStorage;
            const temporaryStore = remember ? sessionStorage : localStorage;
            persistentStore.setItem(SESSION_KEY, userId);
            temporaryStore.removeItem(SESSION_KEY);
        },

        signOut() {
            localStorage.removeItem(SESSION_KEY);
            sessionStorage.removeItem(SESSION_KEY);
        },

        actorId() {
            const user = this.currentUser();
            if (user) return user.id;
            let guestId = localStorage.getItem(GUEST_KEY);
            if (!guestId) {
                guestId = createId('guest');
                localStorage.setItem(GUEST_KEY, guestId);
            }
            return guestId;
        }
    };

    Object.defineProperty(window, 'ComunidadDB', {
        value: Object.freeze(database),
        writable: false
    });
})();