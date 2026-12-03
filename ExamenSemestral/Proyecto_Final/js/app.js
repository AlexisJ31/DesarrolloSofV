let Database;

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

function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.addEventListener('load', () => resolve(reader.result), { once: true });
        reader.addEventListener('error', () => reject(reader.error), { once: true });
        reader.readAsDataURL(file);
    });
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
    const options = document.createElement('button');
    options.type = 'button';
    options.setAttribute('aria-label', 'Opciones');
    options.textContent = '•••';
    header.append(options);

    const content = document.createElement('div');
    const title = document.createElement('h4');
    title.textContent = 'Publicación de la comunidad';
    const text = document.createElement('p');
    text.textContent = post.text;
    content.append(title, text);

    if (post.attachment?.data) {
        if (post.attachment.type.startsWith('image/')) {
            const image = document.createElement('img');
            image.className = 'adjunto-publicacion';
            image.src = post.attachment.data;
            image.alt = post.attachment.name;
            content.append(image);
        } else {
            const download = document.createElement('a');
            download.href = post.attachment.data;
            download.download = post.attachment.name;
            download.textContent = `Descargar ${post.attachment.name}`;
            content.append(download);
        }
    }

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
    if (!feed || !Database) return;

    Database.all('posts').forEach((post) => feed.append(buildPost(post)));

    const form = feed.querySelector('form');
    const input = form?.querySelector('input[type="text"]');
    if (!form || !input) return;

    const typeButtons = [...form.querySelectorAll('[data-post-type]')];
    const fileChooser = document.createElement('input');
    fileChooser.type = 'file';
    fileChooser.hidden = true;
    form.append(fileChooser);
    const attachmentStatus = document.createElement('p');
    attachmentStatus.className = 'mensaje-js';
    attachmentStatus.setAttribute('role', 'status');
    attachmentStatus.hidden = true;
    form.append(attachmentStatus);
    let postType = 'text';
    let selectedFile = null;

    typeButtons.forEach((button) => button.addEventListener('click', () => {
        postType = button.dataset.postType;
        selectedFile = null;
        fileChooser.value = '';
        attachmentStatus.hidden = true;
        typeButtons.forEach((option) => option.setAttribute('aria-pressed', String(option === button)));
        if (postType === 'image') {
            fileChooser.accept = 'image/*';
            fileChooser.click();
        } else if (postType === 'resource') {
            fileChooser.accept = '.pdf,.doc,.docx,.txt,.zip';
            fileChooser.click();
        } else {
            attachmentStatus.textContent = '';
        }
    }));

    fileChooser.addEventListener('change', () => {
        selectedFile = fileChooser.files[0] || null;
        attachmentStatus.hidden = !selectedFile;
        if (selectedFile) attachmentStatus.textContent = `Adjunto seleccionado: ${selectedFile.name}`;
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const text = input.value.trim();

        if (!text && !selectedFile) {
            input.focus();
            showMessage(form, 'Escribe algo o adjunta un archivo antes de compartir.');
            return;
        }
        if (selectedFile && selectedFile.size > 1024 * 1024) {
            showMessage(form, 'El archivo supera el límite local de 1 MB.');
            return;
        }

        try {
            const user = Database.currentUser();
            const attachment = selectedFile ? {
                name: selectedFile.name,
                type: selectedFile.type || 'application/octet-stream',
                size: selectedFile.size,
                data: await readFileAsDataUrl(selectedFile)
            } : null;
            const post = Database.insert('posts', {
                authorId: user?.id || Database.actorId(),
                author: user?.name || 'Usuario invitado',
                text,
                type: postType,
                attachment
            });
            feed.insertBefore(buildPost(post), feed.querySelector('article'));
            input.value = '';
            selectedFile = null;
            fileChooser.value = '';
            attachmentStatus.hidden = true;
            attachmentStatus.textContent = '';
            postType = 'text';
            typeButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.postType === 'text')));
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
            if (!Database) {
                showMessage(registrationForm, 'No se pudo cargar el almacenamiento local. Recarga la página e inténtalo de nuevo.');
                return;
            }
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
                    role: 'Estudiante',
                    program: '',
                    institution: '',
                    location: '',
                    bio: '',
                    skills: []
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
        if (!Database) {
            showMessage(loginForm, 'No se pudo cargar el almacenamiento local. Recarga la página e inténtalo de nuevo.');
            return;
        }
        if (!loginForm.reportValidity()) return;

        const email = loginForm.querySelector('#email').value.trim().toLowerCase();
        const password = loginForm.querySelector('#password').value;
        const user = Database.find('users', (record) => record.email === email);
        if (!user?.passwordSalt || await hashPassword(password, user.passwordSalt) !== user.passwordHash) {
            showMessage(loginForm, 'Correo o contraseña incorrectos para las cuentas guardadas en este navegador.');
            return;
        }

        Database.signIn(user.id, loginForm.querySelector('#remember').checked);
        showMessage(loginForm, 'Sesión iniciada.');
        window.setTimeout(() => { window.location.href = 'inicio.html'; }, 500);
    });

    const recoveryLink = loginForm?.querySelector('a[href="#"]');
    recoveryLink?.addEventListener('click', (event) => {
        event.preventDefault();
        if (!Database) {
            showMessage(loginForm, 'No se pudo cargar el almacenamiento local.');
            return;
        }
        createPasswordRecoveryDialog(loginForm).showModal();
    });
}

function createPasswordRecoveryDialog(loginForm) {
    const dialog = document.createElement('dialog');
    dialog.className = 'dialog-perfil';
    const heading = document.createElement('h2');
    heading.textContent = 'Restablecer contraseña';
    const form = document.createElement('form');
    const emailLabel = document.createElement('label');
    emailLabel.htmlFor = 'recovery-email';
    emailLabel.textContent = 'Correo de la cuenta local';
    const email = document.createElement('input');
    email.id = 'recovery-email';
    email.type = 'email';
    email.required = true;
    const passwordLabel = document.createElement('label');
    passwordLabel.htmlFor = 'recovery-password';
    passwordLabel.textContent = 'Nueva contraseña';
    const password = document.createElement('input');
    password.id = 'recovery-password';
    password.type = 'password';
    password.minLength = 8;
    password.required = true;
    const actions = document.createElement('div');
    actions.className = 'dialog-acciones';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Cancelar';
    close.addEventListener('click', () => dialog.close());
    const submit = document.createElement('button');
    submit.type = 'submit';
    submit.textContent = 'Actualizar contraseña';
    actions.append(close, submit);
    form.append(emailLabel, email, passwordLabel, password, actions);
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!form.reportValidity()) return;
        const user = Database.find('users', (record) => record.email === email.value.trim().toLowerCase());
        if (!user) {
            showMessage(form, 'No existe una cuenta con ese correo en este navegador.');
            return;
        }
        try {
            const salt = createSalt();
            Database.update('users', user.id, {
                passwordSalt: salt,
                passwordHash: await hashPassword(password.value, salt)
            });
            dialog.close();
            showMessage(loginForm, 'Contraseña actualizada en este navegador.');
        } catch {
            showMessage(form, 'No se pudo guardar la nueva contraseña local.');
        }
    });
    dialog.append(heading, form);
    document.body.append(dialog);
    return dialog;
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
        const locationTerms = { panama: ['ciudad de panama', 'panama'], remoto: ['remoto', 'remota'] };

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

function initializeOfferApplications() {
    if (!document.body.classList.contains('pagina-ofertas')) return;

    document.querySelectorAll('.pagina-ofertas main.contenido section > article').forEach((article) => {
        const link = article.querySelector('a[data-postular]');
        const company = article.querySelector('h3')?.textContent.trim() || 'Empresa';
        const title = article.querySelector('h2')?.textContent.trim() || 'Oferta';
        if (!link) return;

        const offerSlug = normalizeText(`${company}-${title}`).replace(/[^a-z0-9]+/g, '-');
        const offerId = `offer-${offerSlug}`;
        const applicantCount = [...article.querySelectorAll('footer span')]
            .find((span) => span.textContent.toLowerCase().includes('aplicantes'));
        if (applicantCount && !applicantCount.dataset.baseCount) {
            const countMatch = /\d+/.exec(applicantCount.textContent);
            applicantCount.dataset.baseCount = String(Number(countMatch?.[0] || 0));
        }

        const updateApplicationView = (actorId) => {
            const application = Database.all('applications').some((item) => item.offerId === offerId && item.actorId === actorId);
            link.textContent = application ? 'Postulación enviada' : 'Postularme';
            link.setAttribute('aria-disabled', String(Boolean(application)));
            if (applicantCount) {
                const total = Database.all('applications').filter((item) => item.offerId === offerId).length;
                applicantCount.textContent = `👥 ${Number(applicantCount.dataset.baseCount) + total} aplicantes`;
            }
        };

        updateApplicationView(Database.actorId());
        link.addEventListener('click', (event) => {
            event.preventDefault();
            const user = Database.currentUser();
            const actorId = user?.id || Database.actorId();
            const existing = Database.all('applications').some((item) => item.offerId === offerId && item.actorId === actorId);
            if (!existing) {
                Database.insert('applications', {
                    offerId,
                    actorId,
                    userId: user?.id || null,
                    company,
                    title,
                    status: 'Enviada'
                });
            }
            updateApplicationView(actorId);
            showMessage(article, existing
                ? 'Ya enviaste una postulación para esta oferta desde este navegador.'
                : 'Postulación guardada localmente en este navegador.');
        });
    });
}

function postIdFor(article) {
    if (article.dataset.postId) return article.dataset.postId;
    const heading = article.querySelector('h4') || article.querySelector('h2') || article.querySelector('h3');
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

function showPostOptions(article) {
    const existingMenu = article.querySelector('.js-menu-publicacion');
    if (existingMenu) {
        existingMenu.remove();
        return;
    }

    const postId = postIdFor(article);
    const post = Database.find('posts', (record) => record.id === postId);
    const actorId = Database.actorId();
    const canDelete = post && post.authorId === actorId;
    const menu = document.createElement('div');
    menu.className = 'js-menu-publicacion';
    const action = document.createElement('button');
    action.type = 'button';
    action.dataset.action = canDelete ? 'delete-post' : 'report-post';
    action.textContent = canDelete ? 'Eliminar mi publicación' : 'Reportar publicación';
    menu.append(action);
    article.append(menu);
}

function handlePostMenuAction(button) {
    const article = button.closest('article');
    const postId = postIdFor(article);
    const actorId = Database.actorId();
    if (button.dataset.action === 'delete-post') {
        Database.removeWhere('comments', (record) => record.postId === postId);
        Database.removeWhere('likes', (record) => record.postId === postId);
        Database.removeWhere('posts', (record) => record.id === postId && record.authorId === actorId);
        article.remove();
        return;
    }

    const alreadyReported = Database.all('reports')
        .some((report) => report.postId === postId && report.reporterId === actorId);
    if (!alreadyReported) Database.insert('reports', { postId, reporterId: actorId });
    button.closest('.js-menu-publicacion').remove();
    showMessage(article, alreadyReported ? 'Ya reportaste esta publicación.' : 'Reporte guardado en este navegador.');
}

function togglePostLike(button, article, postId) {
    const liked = button.getAttribute('aria-pressed') === 'true';
    const actorId = Database.actorId();
    if (liked) {
        Database.removeWhere('likes', (record) => record.postId === postId && record.userId === actorId);
    } else {
        Database.insert('likes', {
            postId,
            userId: actorId,
            title: article.querySelector('h4, h2')?.textContent || 'Publicación',
            excerpt: article.querySelector('p')?.textContent || ''
        });
    }
    setStoredCount(button, 'likes', postId, '👍', 'Likes');
    button.setAttribute('aria-pressed', String(!liked));
}

function togglePostComments(button, article, postId) {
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

    form.addEventListener('submit', (event) => {
        event.preventDefault();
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
}

async function sharePost(article) {
    const title = article.querySelector('h4, h2')?.textContent || document.title;
    try {
        await navigator.clipboard.writeText(`${title} - ${window.location.href}`);
        showMessage(article, 'Enlace copiado.');
    } catch {
        showMessage(article, 'No se pudo copiar automáticamente. Copia la dirección de esta página.');
    }
}

async function handlePostActionClick(event) {
    const menuAction = event.target.closest('.js-menu-publicacion button');
    if (menuAction) {
        handlePostMenuAction(menuAction);
        return;
    }

    const optionsButton = event.target.closest('article header button');
    if (optionsButton) {
        showPostOptions(optionsButton.closest('article'));
        return;
    }

    const button = event.target.closest('article footer button');
    if (!button) return;

    const article = button.closest('article');
    const label = button.textContent;
    const postId = postIdFor(article);
    if (button.dataset.action === 'like' || label.includes('Likes')) {
        togglePostLike(button, article, postId);
    } else if (button.dataset.action === 'comment' || label.includes('Comentarios')) {
        togglePostComments(button, article, postId);
    } else if (label.includes('Compartir')) {
        await sharePost(article);
    }
}

function initializePostActions() {
    if (!Database) return;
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

    document.addEventListener('click', handlePostActionClick);
}

function initializeUserDisplay() {
    if (!Database) return;
    const user = Database.currentUser();
    if (!user) return;

    document.querySelectorAll('.barra-superior a[href="perfil.html"] span').forEach((name) => {
        name.textContent = user.name;
    });
    renderUserProfile(user);

    const headerActions = document.querySelector('.barra-superior > div:last-child');
    if (headerActions && !headerActions.querySelector('[data-action="sign-out"]')) {
        const signOut = document.createElement('button');
        signOut.type = 'button';
        signOut.dataset.action = 'sign-out';
        signOut.textContent = 'Cerrar sesión';
        signOut.addEventListener('click', () => {
            Database.signOut();
            window.location.href = 'login.html';
        });
        headerActions.append(signOut);
    }
}

function initializeGlobalControls() {
    document.querySelectorAll('button[aria-label="Notificaciones"]').forEach((button) => {
        button.addEventListener('click', () => showMessage(button, 'No tienes notificaciones nuevas.'));
    });

    document.querySelectorAll('.pagina-inicio .barra-derecha a[href^="#"]').forEach((link) => {
        link.addEventListener('click', (event) => {
            event.preventDefault();
            const search = document.querySelector('.pagina-inicio .barra-superior input[type="search"]');
            if (!search) return;
            search.value = link.textContent.trim().replace(/^#/, '');
            search.dispatchEvent(new Event('input', { bubbles: true }));
        });
    });

    document.querySelectorAll('.pagina-sobre footer a[href="#"]').forEach((link) => {
        link.addEventListener('click', (event) => {
            event.preventDefault();
            const message = link.textContent.trim() === 'Soporte'
                ? 'El contacto de soporte aún no está configurado.'
                : `${link.textContent.trim()}: esta versión es un prototipo local.`;
            showMessage(link, message);
        });
    });

    const templateLink = document.querySelector('.pagina-inicio .descargar-plantilla');
    if (templateLink) {
        const template = [
            'CURRICULUM VITAE',
            '',
            'Nombre completo:',
            'Correo electrónico:',
            'Teléfono:',
            'Ubicación:',
            '',
            'PERFIL PROFESIONAL',
            'Escribe un resumen breve de tu formación e intereses.',
            '',
            'FORMACIÓN ACADÉMICA',
            'Institución | Carrera | Fechas',
            '',
            'EXPERIENCIA Y PROYECTOS',
            'Proyecto o puesto | Fechas | Responsabilidades y logros',
            '',
            'HABILIDADES',
            'Incluye herramientas y conocimientos relevantes.'
        ].join('\n');
        templateLink.href = URL.createObjectURL(new Blob([template], { type: 'text/plain;charset=utf-8' }));
    }
}

function renderUserProfile(user) {
    const profile = document.querySelector('.pagina-perfil');
    if (!profile) return;

    const details = profile.querySelector('.contenido > section > div > div');
    const profileName = details?.querySelector('h1');
    const profileDetails = details?.querySelectorAll('p');
    if (profileName) profileName.textContent = user.name;
    if (profileDetails?.[0]) profileDetails[0].textContent = `${user.role || 'Estudiante'} • ${user.program || 'Carrera sin especificar'}`;
    if (profileDetails?.[1]) profileDetails[1].textContent = `🎓 ${user.institution || 'Institución sin especificar'} | 📍 ${user.location || 'Ubicación sin especificar'}`;

    const about = profile.querySelector('.columnas-perfil > aside section > p');
    if (about) about.textContent = user.bio || 'Añade una descripción desde Editar perfil.';

    const skillsList = profile.querySelector('.columnas-perfil > aside section > ul');
    if (skillsList) {
        skillsList.replaceChildren();
        (user.skills || []).forEach((skill) => {
            const item = document.createElement('li');
            item.textContent = skill;
            skillsList.append(item);
        });
        if (!user.skills?.length) {
            const item = document.createElement('li');
            item.textContent = 'Añade tus habilidades desde Editar perfil.';
            skillsList.append(item);
        }
    }

    profile.querySelectorAll('article h3').forEach((heading) => {
        const role = heading.querySelector('span');
        heading.textContent = user.name;
        if (role) heading.append(' ', role);
    });
}

function createProfileEditor(user, onSave) {
    const dialog = document.createElement('dialog');
    dialog.className = 'dialog-perfil';
    const heading = document.createElement('h2');
    heading.textContent = 'Editar perfil';
    const form = document.createElement('form');
    const fields = [
        ['name', 'Nombre', 'text', user.name || '', true],
        ['program', 'Carrera', 'text', user.program || '', false],
        ['institution', 'Institución', 'text', user.institution || '', false],
        ['location', 'Ubicación', 'text', user.location || '', false],
        ['bio', 'Sobre mí', 'textarea', user.bio || '', false],
        ['skills', 'Habilidades (separadas por comas)', 'text', (user.skills || []).join(', '), false]
    ];

    fields.forEach(([name, labelText, type, value, required]) => {
        const group = document.createElement('div');
        const label = document.createElement('label');
        label.htmlFor = `perfil-${name}`;
        label.textContent = labelText;
        const control = type === 'textarea' ? document.createElement('textarea') : document.createElement('input');
        control.id = `perfil-${name}`;
        control.name = name;
        control.value = value;
        control.required = required;
        group.append(label, control);
        form.append(group);
    });

    const actions = document.createElement('div');
    actions.className = 'dialog-acciones';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancelar';
    cancel.addEventListener('click', () => dialog.close());
    const save = document.createElement('button');
    save.type = 'submit';
    save.textContent = 'Guardar cambios';
    actions.append(cancel, save);
    form.append(actions);
    form.addEventListener('submit', (event) => {
        event.preventDefault();
        if (!form.reportValidity()) return;
        const updatedUser = Database.update('users', user.id, {
            name: form.querySelector('#perfil-name').value.trim(),
            program: form.querySelector('#perfil-program').value.trim(),
            institution: form.querySelector('#perfil-institution').value.trim(),
            location: form.querySelector('#perfil-location').value.trim(),
            bio: form.querySelector('#perfil-bio').value.trim(),
            skills: form.querySelector('#perfil-skills').value.split(',').map((skill) => skill.trim()).filter(Boolean)
        });
        dialog.close();
        onSave(updatedUser);
    });

    dialog.append(heading, form);
    document.body.append(dialog);
    return dialog;
}

function initializeProfileControls() {
    const profile = document.querySelector('.pagina-perfil');
    if (!profile || !Database) return;

    const user = Database.currentUser();
    const postsSection = profile.querySelector('.columnas-perfil > section');
    if (user && postsSection) {
        Database.all('posts')
            .filter((post) => post.authorId === user.id)
            .forEach((post) => postsSection.insertBefore(buildPost(post), postsSection.querySelector(':scope > article')));
        const stats = [...profile.querySelectorAll('.columnas-perfil > aside dl dd')];
        if (stats[0]) stats[0].textContent = String(postsSection.querySelectorAll(':scope > article').length);
        if (stats[1]) stats[1].textContent = String(Database.all('applications').filter((application) => application.userId === user.id).length);
    }

    const editButton = [...profile.querySelectorAll('button')].find((button) => button.textContent.includes('Editar perfil'));
    editButton?.addEventListener('click', () => {
        if (!user) {
            showMessage(editButton, 'Inicia sesión en este navegador para editar tu perfil.');
            return;
        }
        const editor = createProfileEditor(user, (updatedUser) => {
            renderUserProfile(updatedUser);
            document.querySelectorAll('.barra-superior a[href="perfil.html"] span').forEach((name) => {
                name.textContent = updatedUser.name;
            });
            showMessage(editButton, 'Perfil actualizado en este navegador.');
        });
        editor.showModal();
    });

    const section = profile.querySelector('.columnas-perfil > section');
    const tabs = section ? [...section.querySelectorAll('nav a')] : [];
    const articles = section ? [...section.querySelectorAll(':scope > article')] : [];
    let activityView = section?.querySelector('.actividad-perfil');
    if (section && !activityView) {
        activityView = document.createElement('div');
        activityView.className = 'actividad-perfil';
        activityView.hidden = true;
        section.querySelector('nav').after(activityView);
    }

    tabs.forEach((tab) => tab.addEventListener('click', (event) => {
        event.preventDefault();
        const tabName = tab.textContent.trim();
        const showPosts = tabName === 'Publicaciones';
        tabs.forEach((item) => item.setAttribute('aria-current', String(item === tab)));
        articles.forEach((article) => { article.hidden = !showPosts; });
        activityView.hidden = showPosts;
        activityView.replaceChildren();
        if (showPosts) return;

        const actorId = Database.actorId();
        const isResponses = tabName === 'Respuestas';
        const records = Database.all(isResponses ? 'comments' : 'likes')
            .filter((record) => record.userId === actorId);
        records.forEach((record) => {
            const card = document.createElement('article');
            const title = document.createElement('h4');
            const text = document.createElement('p');
            if (isResponses) {
                title.textContent = 'Tu respuesta';
                text.textContent = record.text;
            } else {
                title.textContent = record.title || 'Publicación que te gustó';
                text.textContent = record.excerpt || Database.find('posts', (post) => post.id === record.postId)?.text || '';
            }
            card.append(title, text);
            activityView.append(card);
        });
        if (!records.length) {
            const empty = document.createElement('p');
            empty.textContent = `Todavía no tienes ${normalizeText(tabName)} guardadas.`;
            activityView.append(empty);
        }
    }));
}

document.addEventListener('DOMContentLoaded', () => {
    Database = window.ComunidadDB;
    initializeAccountForms();
    if (!Database) {
        console.error('ComunidadDB failed to load.');
        return;
    }
    initializeGlobalControls();
    initializeUserDisplay();
    initializePublications();
    initializeCommunitySearch();
    initializeOfferFilters();
    initializeOfferApplications();
    initializeProfileControls();
    initializePostActions();
});