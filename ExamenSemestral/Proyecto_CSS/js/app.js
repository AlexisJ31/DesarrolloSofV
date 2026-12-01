const Database = window.ComunidadDB;

function normalizeText(value) {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function createSalt() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password, salt) {
    const saltBytes = new Uint8Array(salt.match(/.{2}/g).map((part) => Number.parseInt(part, 16)));
    const key = await crypto.subtle.importKey(
        'raw',
        new TextEncoder().encode(password),
        'PBKDF2',
        false,
        ['deriveBits']
    );
    const hash = await crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: saltBytes, iterations: 120000, hash: 'SHA-256' },
        key,
        256
    );
    return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function showMessage(anchor, message) {
    let notice = anchor.nextElementSibling;

    if (!notice?.classList.contains('mensaje-js')) {
        notice = document.createElement('p');
        notice.className = 'mensaje-js';
        notice.setAttribute('role', 'status');
        anchor.after(notice);
    }

    notice.textContent = message;
}

function buildPost(post) {
    const article = document.createElement('article');
    article.className = 'publicacion-usuario';
    article.dataset.postId = post.id;

    const header = document.createElement('header');
    const user = document.createElement('div');
    const avatar = document.createElement('img');
    avatar.src = 'avatar.svg';
    avatar.alt = 'Avatar de usuario';
    const identity = document.createElement('div');
    const name = document.createElement('h3');
    name.textContent = post.author || 'Nombre de Usuario';
    const role = document.createElement('span');
    role.textContent = 'Estudiante';
    name.append(' ', role);
    const time = document.createElement('time');
    time.dateTime = post.createdAt || new Date().toISOString();
    time.textContent = 'Ahora';
    identity.append(name, time);
    user.append(avatar, identity);
    header.append(user);

    const content = document.createElement('div');
    const title = document.createElement('h4');
    title.textContent = 'Publicación de la comunidad';
    const text = document.createElement('p');
    text.textContent = post.text;
    content.append(title, text);

    const separator = document.createElement('hr');
    const footer = document.createElement('footer');
    const actions = [
        ['like', '👍 0 Likes'],
        ['comment', '💬 0 Comentarios'],
        ['share', '🔗 Compartir']
    ];
    actions.forEach(([action, label]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.action = action;
        button.textContent = label;
        if (action === 'like') button.setAttribute('aria-pressed', 'false');
        footer.append(button);
    });
    article.append(header, content, separator, footer);

    return article;
}

function initializePublications() {
    const feed = document.querySelector('.pagina-inicio main.contenido');
    if (!feed) return;

    Database.all('posts').forEach((post) => feed.append(buildPost(post)));

    const form = feed.querySelector('form');
    const input = form?.querySelector('input[type="text"]');
    if (!form || !input) return;

    form.addEventListener('submit', (event) => {
        event.preventDefault();
        const text = input.value.trim();

        if (!text) {
            input.focus();
            showMessage(form, 'Escribe algo antes de compartir.');
            return;
        }

        try {
            const user = Database.currentUser();
            const post = Database.insert('posts', {
                authorId: user?.id || Database.actorId(),
                author: user?.name || 'Usuario invitado',
                text
            });
            feed.insertBefore(buildPost(post), feed.querySelector('article'));
            input.value = '';
            showMessage(form, 'Publicación guardada en la base de datos local del navegador.');
        } catch {
            showMessage(form, 'No se pudo guardar. Revisa el almacenamiento disponible en este navegador.');
        }
    });
}

function initializeAccountForms() {
    const registrationForm = document.querySelector('.pagina-registro form');
    if (registrationForm) {
        const password = registrationForm.querySelector('#password');
        const confirmation = registrationForm.querySelector('#confirm-password');
        const email = registrationForm.querySelector('#email');
        const name = registrationForm.querySelector('#name');
        password.minLength = 8;

        [email, password, confirmation].forEach((input) => {
            input.addEventListener('input', () => input.setCustomValidity(''));
        });
        registrationForm.addEventListener('submit', async (event) => {
            event.preventDefault();
            const normalizedEmail = email.value.trim().toLowerCase();
            email.setCustomValidity(
                Database.all('users').some((user) => user.email === normalizedEmail)
                    ? 'Ya existe una cuenta con este correo en este navegador.'
                    : ''
            );
            password.setCustomValidity(
                password.value.length >= 8 ? '' : 'La contraseña debe tener al menos 8 caracteres.'
            );
            confirmation.setCustomValidity(
                password.value === confirmation.value ? '' : 'Las contraseñas no coinciden.'
            );

            if (!registrationForm.reportValidity()) return;

            try {
                const salt = createSalt();
                const user = Database.insert('users', {
                    name: name.value.trim(),
                    email: normalizedEmail,
                    passwordSalt: salt,
                    passwordHash: await hashPassword(password.value, salt),
                    role: 'Estudiante'
                });
                Database.signIn(user.id);
                showMessage(registrationForm, 'Cuenta creada y guardada en la base de datos local de este navegador.');
                window.setTimeout(() => { window.location.href = 'inicio.html'; }, 700);
            } catch {
                showMessage(registrationForm, 'No se pudo guardar la cuenta en este navegador.');
            }
        });
    }

    const loginForm = document.querySelector('.pagina-login form');
    loginForm?.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!loginForm.reportValidity()) return;

        const email = loginForm.querySelector('#email').value.trim().toLowerCase();
        const password = loginForm.querySelector('#password').value;
        const user = Database.find('users', (record) => record.email === email);
        if (!user?.passwordSalt || await hashPassword(password, user.passwordSalt) !== user.passwordHash) {
            showMessage(loginForm, 'Correo o contraseña incorrectos para las cuentas guardadas en este navegador.');
            return;
        }

        Database.signIn(user.id);
        showMessage(loginForm, 'Sesión iniciada.');
        window.setTimeout(() => { window.location.href = 'inicio.html'; }, 500);
    });
}

function initializeCommunitySearch() {
    const searchForms = document.querySelectorAll('.barra-superior form');

    searchForms.forEach((form) => {
        const input = form.querySelector('input[type="search"]');
        if (!input) return;

        form.addEventListener('submit', (event) => event.preventDefault());
        input.addEventListener('input', () => {
            const query = normalizeText(input.value);
            document.querySelectorAll('main article').forEach((article) => {
                article.hidden = query !== '' && !normalizeText(article.textContent).includes(query);
            });
        });
    });
}

function initializeOfferFilters() {
    if (!document.body.classList.contains('pagina-ofertas')) return;

    const form = document.querySelector('.pagina-ofertas main.contenido header form');
    const search = form?.querySelector('input[type="search"]');
    const selectors = form ? [...form.querySelectorAll('select')] : [];
    const offerCards = [...document.querySelectorAll('.pagina-ofertas main.contenido section > article')];
    if (!form || !search) return;

    const applyFilters = () => {
        const query = normalizeText(search.value);
        const [area, location, modality] = selectors.map((select) => normalizeText(select.value));
        const areaTerms = { tec: ['tecnologia', 'desarrollo', 'soporte', 'ti', 'infraestructura'], diseno: ['diseno'] };
        const locationTerms = { cdmx: ['ciudad de mexico'], remoto: ['remoto', 'remota'] };

        offerCards.forEach((card) => {
            const text = normalizeText(card.textContent);
            const matchesQuery = !query || text.includes(query);
            const matchesArea = !area || (areaTerms[area] || [area]).some((term) => text.includes(term));
            const matchesLocation = !location || (locationTerms[location] || [location]).some((term) => text.includes(term));
            const matchesModality = !modality || text.includes(modality);
            card.hidden = !(matchesQuery && matchesArea && matchesLocation && matchesModality);
        });
    };

    form.addEventListener('submit', (event) => {
        event.preventDefault();
        applyFilters();
    });
    search.addEventListener('input', applyFilters);
    selectors.forEach((select) => select.addEventListener('change', applyFilters));
}

function postIdFor(article) {
    if (article.dataset.postId) return article.dataset.postId;
    const heading = article.querySelector('h4, h2, h3');
    const slug = normalizeText(heading?.textContent || 'publicacion').replace(/[^a-z0-9]+/g, '-');
    article.dataset.postId = `seed-${slug}`;
    return article.dataset.postId;
}

function setStoredCount(button, table, postId, emoji, label) {
    if (!button.dataset.baseCount) {
        button.dataset.baseCount = String(Number(button.textContent.match(/\d+/)?.[0] || 0));
    }
    const baseCount = Number(button.dataset.baseCount);
    const records = Database.all(table).filter((record) => record.postId === postId);
    button.textContent = `${emoji} ${baseCount + records.length} ${label}`;
    return records;
}

function initializePostActions() {
    const actorId = Database.actorId();
    document.querySelectorAll('main article').forEach((article) => {
        const footer = article.querySelector('footer');
        if (!footer) return;
        const buttons = [...footer.querySelectorAll('button')];
        const likeButton = buttons.find((button) => button.dataset.action === 'like' || button.textContent.includes('Likes'));
        const commentButton = buttons.find((button) => button.dataset.action === 'comment' || button.textContent.includes('Comentarios'));
        if (!likeButton && !commentButton) return;

        const postId = postIdFor(article);
        if (likeButton) {
            const likes = setStoredCount(likeButton, 'likes', postId, '👍', 'Likes');
            likeButton.setAttribute('aria-pressed', String(likes.some((like) => like.userId === actorId)));
        }
        if (commentButton) setStoredCount(commentButton, 'comments', postId, '💬', 'Comentarios');
    });

    document.addEventListener('click', async (event) => {
        const button = event.target.closest('article footer button');
        if (!button) return;

        const article = button.closest('article');
        const label = button.textContent;
        const postId = postIdFor(article);

        if (button.dataset.action === 'like' || label.includes('Likes')) {
            const liked = button.getAttribute('aria-pressed') === 'true';
            const actorId = Database.actorId();
            if (liked) {
                Database.removeWhere('likes', (record) => record.postId === postId && record.userId === actorId);
            } else {
                Database.insert('likes', { postId, userId: actorId });
            }
            setStoredCount(button, 'likes', postId, '👍', 'Likes');
            button.setAttribute('aria-pressed', String(!liked));
            return;
        }

        if (button.dataset.action === 'comment' || label.includes('Comentarios')) {
            let panel = article.querySelector('.js-comentarios');
            if (panel) {
                panel.hidden = !panel.hidden;
                return;
            }

            panel = document.createElement('div');
            panel.className = 'js-comentarios';
            const form = document.createElement('form');
            const input = document.createElement('input');
            input.type = 'text';
            input.placeholder = 'Escribe un comentario';
            input.setAttribute('aria-label', 'Escribe un comentario');
            input.required = true;
            const submit = document.createElement('button');
            submit.type = 'submit';
            submit.textContent = 'Comentar';
            const list = document.createElement('ul');
            form.append(input, submit);
            panel.append(form, list);
            article.append(panel);

            Database.all('comments')
                .filter((comment) => comment.postId === postId)
                .reverse()
                .forEach((comment) => {
                    const item = document.createElement('li');
                    item.textContent = `${comment.author}: ${comment.text}`;
                    list.append(item);
                });

            form.addEventListener('submit', (submitEvent) => {
                submitEvent.preventDefault();
                const text = input.value.trim();
                if (!text) return;
                try {
                    const user = Database.currentUser();
                    const comment = Database.insert('comments', {
                        postId,
                        userId: user?.id || Database.actorId(),
                        author: user?.name || 'Usuario invitado',
                        text
                    });
                    const item = document.createElement('li');
                    item.textContent = `${comment.author}: ${comment.text}`;
                    list.append(item);
                    setStoredCount(button, 'comments', postId, '💬', 'Comentarios');
                    input.value = '';
                } catch {
                    showMessage(panel, 'No se pudo guardar el comentario en este navegador.');
                }
            });
            input.focus();
            return;
        }

        if (label.includes('Compartir')) {
            const title = article.querySelector('h4, h2')?.textContent || document.title;
            try {
                await navigator.clipboard.writeText(`${title} - ${window.location.href}`);
                showMessage(article, 'Enlace copiado.');
            } catch {
                showMessage(article, 'No se pudo copiar automáticamente. Copia la dirección de esta página.');
            }
        }
    });
}

function initializeUserDisplay() {
    const user = Database.currentUser();
    if (!user) return;

    document.querySelectorAll('.barra-superior a[href="perfil.html"] span').forEach((name) => {
        name.textContent = user.name;
    });
    const profileName = document.querySelector('.pagina-perfil .contenido > section h1');
    if (profileName) profileName.textContent = user.name;
}

function initializeProfileControls() {
    const profile = document.querySelector('.pagina-perfil');
    if (!profile) return;

    const user = Database.currentUser();
    const nameHeading = profile.querySelector('.contenido > section h1');
    const postsSection = profile.querySelector('.columnas-perfil > section');
    if (user && postsSection) {
        Database.all('posts')
            .filter((post) => post.authorId === user.id)
            .forEach((post) => postsSection.insertBefore(buildPost(post), postsSection.querySelector(':scope > article')));
    }

    const editButton = [...profile.querySelectorAll('button')].find((button) => button.textContent.includes('Editar perfil'));
    editButton?.addEventListener('click', () => {
        if (!user) {
            showMessage(editButton, 'Inicia sesión en este navegador para editar tu perfil.');
            return;
        }
        const currentName = nameHeading?.textContent || 'Nombre de Usuario';
        const updatedName = window.prompt('Nombre para mostrar:', currentName)?.trim();
        if (!updatedName) return;
        Database.update('users', user.id, { name: updatedName });
        if (nameHeading) nameHeading.textContent = updatedName;
        document.querySelectorAll('.barra-superior a[href="perfil.html"] span').forEach((name) => {
            name.textContent = updatedName;
        });
        profile.querySelectorAll('article h3').forEach((heading) => {
            const role = heading.querySelector('span');
            heading.textContent = updatedName;
            if (role) heading.append(' ', role);
        });
    });

    const section = profile.querySelector('.columnas-perfil > section');
    const tabs = section ? [...section.querySelectorAll('nav a')] : [];
    const articles = section ? [...section.querySelectorAll(':scope > article')] : [];
    tabs.forEach((tab) => tab.addEventListener('click', (event) => {
        event.preventDefault();
        const showPosts = tab.textContent.trim() === 'Publicaciones';
        articles.forEach((article) => { article.hidden = !showPosts; });
        if (!showPosts) {
            showMessage(section.querySelector('nav'), `No hay ${normalizeText(tab.textContent.trim())} para mostrar todavía.`);
        } else {
            const notice = section.querySelector('nav + .mensaje-js');
            notice?.remove();
        }
    }));
}

document.addEventListener('DOMContentLoaded', () => {
    initializeUserDisplay();
    initializeAccountForms();
    initializePublications();
    initializeCommunitySearch();
    initializeOfferFilters();
    initializeProfileControls();
    initializePostActions();
});