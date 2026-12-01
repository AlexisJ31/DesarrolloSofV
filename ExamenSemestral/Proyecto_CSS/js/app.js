const POSTS_STORAGE_KEY = 'comunidadPractica.publicaciones';
const USER_STORAGE_KEY = 'comunidadPractica.usuario';

function normalizeText(value) {
    return value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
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

function loadSavedPosts() {
    try {
        const savedPosts = JSON.parse(localStorage.getItem(POSTS_STORAGE_KEY) || '[]');
        return Array.isArray(savedPosts) ? savedPosts : [];
    } catch {
        return [];
    }
}

function buildPost(post) {
    const article = document.createElement('article');
    article.className = 'publicacion-usuario';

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
    footer.innerHTML = '<button type="button" aria-pressed="false">👍 0 Likes</button> <button type="button">💬 0 Comentarios</button> <button type="button">🔗 Compartir</button>';
    article.append(header, content, separator, footer);

    return article;
}

function initializePublications() {
    const feed = document.querySelector('.pagina-inicio main.contenido');
    if (!feed) return;

    const savedPosts = loadSavedPosts();
    savedPosts.forEach((post) => feed.append(buildPost(post)));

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

        const post = {
            author: localStorage.getItem(USER_STORAGE_KEY) || 'Nombre de Usuario',
            text,
            createdAt: new Date().toISOString()
        };
        const posts = loadSavedPosts();
        posts.unshift(post);
        localStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(posts));
        feed.insertBefore(buildPost(post), feed.querySelector('article'));
        input.value = '';
        showMessage(form, 'Tu publicación se guardó en este navegador.');
    });
}

function initializeAccountForms() {
    const registrationForm = document.querySelector('.pagina-registro form');
    if (registrationForm) {
        const password = registrationForm.querySelector('#password');
        const confirmation = registrationForm.querySelector('#confirm-password');

        confirmation?.addEventListener('input', () => confirmation.setCustomValidity(''));
        registrationForm.addEventListener('submit', (event) => {
            event.preventDefault();
            confirmation.setCustomValidity(
                password.value === confirmation.value ? '' : 'Las contraseñas no coinciden.'
            );

            if (!registrationForm.reportValidity()) return;

            localStorage.setItem(USER_STORAGE_KEY, registrationForm.querySelector('#name').value.trim());
            showMessage(registrationForm, 'Datos validados. Para crear una cuenta real hace falta conectar un backend.');
        });
    }

    const loginForm = document.querySelector('.pagina-login form');
    loginForm?.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!loginForm.reportValidity()) return;
        showMessage(loginForm, 'Formulario validado. La autenticación requiere un backend.');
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

function initializePostActions() {
    document.addEventListener('click', async (event) => {
        const button = event.target.closest('article footer button');
        if (!button) return;

        const article = button.closest('article');
        const label = button.textContent;

        if (label.includes('Likes')) {
            const liked = button.getAttribute('aria-pressed') === 'true';
            const count = Number(label.match(/\d+/)?.[0] || 0) + (liked ? -1 : 1);
            button.textContent = `👍 ${count} Likes`;
            button.setAttribute('aria-pressed', String(!liked));
            return;
        }

        if (label.includes('Comentarios')) {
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

            form.addEventListener('submit', (submitEvent) => {
                submitEvent.preventDefault();
                const text = input.value.trim();
                if (!text) return;
                const item = document.createElement('li');
                item.textContent = text;
                list.append(item);
                const count = Number(button.textContent.match(/\d+/)?.[0] || 0) + 1;
                button.textContent = `💬 ${count} Comentarios`;
                input.value = '';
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

function initializeProfileControls() {
    const profile = document.querySelector('.pagina-perfil');
    if (!profile) return;

    const nameHeading = profile.querySelector('.contenido > section h1');
    const savedName = localStorage.getItem(USER_STORAGE_KEY);
    if (savedName && nameHeading) nameHeading.textContent = savedName;

    const editButton = [...profile.querySelectorAll('button')].find((button) => button.textContent.includes('Editar perfil'));
    editButton?.addEventListener('click', () => {
        const currentName = nameHeading?.textContent || 'Nombre de Usuario';
        const updatedName = window.prompt('Nombre para mostrar:', currentName)?.trim();
        if (!updatedName) return;
        localStorage.setItem(USER_STORAGE_KEY, updatedName);
        if (nameHeading) nameHeading.textContent = updatedName;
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
    initializeAccountForms();
    initializePublications();
    initializeCommunitySearch();
    initializeOfferFilters();
    initializePostActions();
    initializeProfileControls();
});