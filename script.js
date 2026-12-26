const STORAGE_KEY = "innovault_submitted_projects";
const FILE_DB_NAME = "innovault_files_db";
const FILE_STORE_NAME = "project_files";
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const activeObjectUrls = [];

function openFileDB() {
    return new Promise(function (resolve, reject) {
        if (!("indexedDB" in window)) {
            reject(new Error("IndexedDB unavailable"));
            return;
        }
        const request = indexedDB.open(FILE_DB_NAME, 1);
        request.onupgradeneeded = function (event) {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(FILE_STORE_NAME)) {
                db.createObjectStore(FILE_STORE_NAME);
            }
        };
        request.onsuccess = function () { resolve(request.result); };
        request.onerror = function () { reject(request.error); };
    });
}

async function storeUploadedFile(fileId, file) {
    const db = await openFileDB();
    return new Promise(function (resolve, reject) {
        const tx = db.transaction(FILE_STORE_NAME, "readwrite");
        tx.objectStore(FILE_STORE_NAME).put(file, fileId);
        tx.oncomplete = function () { db.close(); resolve(true); };
        tx.onerror = function () { db.close(); reject(tx.error); };
    });
}

async function getUploadedFile(fileId) {
    const db = await openFileDB();
    return new Promise(function (resolve, reject) {
        const tx = db.transaction(FILE_STORE_NAME, "readonly");
        const req = tx.objectStore(FILE_STORE_NAME).get(fileId);
        req.onsuccess = function () { db.close(); resolve(req.result || null); };
        req.onerror = function () { db.close(); reject(req.error); };
    });
}

function formatFileSize(bytes) {
    if (!bytes || bytes < 1024) {
        return (bytes || 0) + " B";
    }
    if (bytes < 1024 * 1024) {
        return (bytes / 1024).toFixed(1) + " KB";
    }
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
}

function getFileExtension(name) {
    const parts = String(name || "").split(".");
    return parts.length > 1 ? parts.pop().toUpperCase().slice(0, 8) : "FILE";
}

function loadProjects() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
        return [];
    }
}

function saveProjects(projects) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
        return true;
    } catch (err) {
        return false;
    }
}

function compressImage(file, maxWidth, quality) {
    return new Promise(function (resolve, reject) {
        const reader = new FileReader();
        reader.onload = function (e) {
            const img = new Image();
            img.onload = function () {
                const scale = Math.min(1, maxWidth / img.width);
                const canvas = document.createElement("canvas");
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);
                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL("image/jpeg", quality));
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function readFileAsDataURL(file) {
    return new Promise(function (resolve, reject) {
        const reader = new FileReader();
        reader.onload = function (e) {
            resolve(e.target.result);
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

function renderSubmittedProjects() {
    while (activeObjectUrls.length > 0) {
        URL.revokeObjectURL(activeObjectUrls.pop());
    }

    const container = document.getElementById("submittedProjectsContainer");
    const projects = loadProjects();
    container.innerHTML = "";

    if (projects.length === 0) {
        const empty = document.createElement("p");
        empty.className = "empty-state";
        empty.textContent = "No projects submitted yet. Use the form below to add your project!";
        container.appendChild(empty);
        return;
    }

    projects.forEach(function (project, idx) {
        const card = document.createElement("div");
        card.className = "featured-card reveal-block is-visible";
        card.style.setProperty("--block-delay", (idx * 60) + "ms");
        card.dataset.category = project.category || "";

        if (project.imageData) {
            const img = document.createElement("img");
            img.className = "card-thumbnail";
            img.src = project.imageData;
            img.alt = project.title + " screenshot";
            card.appendChild(img);
        }

        const title = document.createElement("h3");
        title.textContent = project.title;

        const abstract = document.createElement("p");
        abstract.textContent = project.abstract;

        const department = document.createElement("p");
        const deptLabel = document.createElement("strong");
        deptLabel.textContent = "Department: ";
        department.appendChild(deptLabel);
        department.appendChild(document.createTextNode(project.department));

        const tech = document.createElement("p");
        const techLabel = document.createElement("strong");
        techLabel.textContent = "Technologies: ";
        tech.appendChild(techLabel);
        tech.appendChild(document.createTextNode(project.technologies));

        const category = document.createElement("span");
        category.textContent = project.category;

        card.appendChild(title);
        card.appendChild(abstract);
        card.appendChild(department);
        card.appendChild(tech);
        card.appendChild(category);

        if (project.fileName && (project.fileId || project.fileData)) {
            const ext = getFileExtension(project.fileName);
            const sizeText = project.fileSize ? " (" + formatFileSize(project.fileSize) + ")" : "";
            const downloadLink = document.createElement("a");
            downloadLink.className = "download-btn";
            downloadLink.download = project.fileName;
            downloadLink.textContent = "[" + ext + "] Download " + project.fileName + sizeText;

            if (project.fileData) {
                downloadLink.href = project.fileData;
            } else if (project.fileId) {
                downloadLink.href = "#";
                downloadLink.addEventListener("click", async function (event) {
                    event.preventDefault();
                    try {
                        const blob = await getUploadedFile(project.fileId);
                        if (!blob) {
                            alert("File is no longer available in browser storage.");
                            return;
                        }
                        const url = URL.createObjectURL(blob);
                        activeObjectUrls.push(url);
                        const temp = document.createElement("a");
                        temp.href = url;
                        temp.download = project.fileName;
                        document.body.appendChild(temp);
                        temp.click();
                        temp.remove();
                    } catch (err) {
                        alert("Could not retrieve the uploaded file.");
                    }
                });
            }

            card.appendChild(document.createElement("br"));
            card.appendChild(downloadLink);
        }

        container.appendChild(card);
    });
}

function searchProjects() {
    const input = document.getElementById("projectSearch").value.trim().toLowerCase();

    document.querySelectorAll(".category-card").forEach(function (card) {
        const text = card.innerText.toLowerCase();
        card.style.display = (input === "" || text.includes(input)) ? "block" : "none";
    });

    document.querySelectorAll(".featured-card").forEach(function (card) {
        const text = (card.innerText + " " + (card.dataset.category || "")).toLowerCase();
        card.style.display = (input === "" || text.includes(input)) ? "block" : "none";
    });
}

function filterByCategory(categoryName) {
    const searchInput = document.getElementById("projectSearch");
    searchInput.value = categoryName;
    searchProjects();
}

function clearSearch() {
    const searchInput = document.getElementById("projectSearch");
    searchInput.value = "";
    searchProjects();
}

document.getElementById("projectSearch").addEventListener("input", searchProjects);
document.getElementById("searchBtn").addEventListener("click", searchProjects);
document.getElementById("clearSearchBtn").addEventListener("click", clearSearch);

document.querySelectorAll(".category-card[data-category]").forEach(function (card) {
    card.addEventListener("click", function () {
        filterByCategory(card.dataset.category);
    });
});

const imageInput = document.getElementById("projectImage");
const imagePreview = document.getElementById("imagePreview");
const fileInput = document.getElementById("projectFile");
const uploadDropzone = document.getElementById("uploadDropzone");
const fileInfoRow = document.getElementById("fileInfoRow");
const fileInfo = document.getElementById("fileInfo");
const fileRemoveBtn = document.getElementById("fileRemoveBtn");
let selectedDocFile = null;

function updateSelectedFileUI(file) {
    selectedDocFile = file || null;
    if (!selectedDocFile) {
        fileInfo.innerHTML = "";
        fileInfoRow.classList.remove("visible");
        return;
    }
    const ext = getFileExtension(selectedDocFile.name);
    fileInfo.innerHTML = "";
    const badge = document.createElement("span");
    badge.className = "file-badge";
    badge.textContent = ext;
    fileInfo.appendChild(badge);
    fileInfo.appendChild(document.createTextNode(selectedDocFile.name + " (" + formatFileSize(selectedDocFile.size) + ")"));
    fileInfoRow.classList.add("visible");
}

imageInput.addEventListener("change", function () {
    const file = imageInput.files && imageInput.files[0];
    if (!file) {
        imagePreview.src = "";
        imagePreview.classList.remove("visible");
        return;
    }
    const reader = new FileReader();
    reader.onload = function (e) {
        imagePreview.src = e.target.result;
        imagePreview.classList.add("visible");
    };
    reader.readAsDataURL(file);
});

fileInput.addEventListener("change", function () {
    const file = fileInput.files && fileInput.files[0];
    updateSelectedFileUI(file);
});

fileRemoveBtn.addEventListener("click", function () {
    fileInput.value = "";
    updateSelectedFileUI(null);
});

["dragenter", "dragover"].forEach(function (evtName) {
    uploadDropzone.addEventListener(evtName, function (event) {
        event.preventDefault();
        uploadDropzone.classList.add("is-dragover");
    });
});

["dragleave", "drop"].forEach(function (evtName) {
    uploadDropzone.addEventListener(evtName, function (event) {
        event.preventDefault();
        uploadDropzone.classList.remove("is-dragover");
    });
});

uploadDropzone.addEventListener("drop", function (event) {
    const dropped = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (dropped) {
        updateSelectedFileUI(dropped);
    }
});

document.getElementById("submitProjectForm").addEventListener("submit", async function (event) {
    event.preventDefault();

    const form = event.currentTarget;
    const formData = new FormData(form);
    const status = document.getElementById("formStatus");
    status.classList.remove("error");

    const imageFile = imageInput.files && imageInput.files[0];
    const docFile = selectedDocFile || (fileInput.files && fileInput.files[0]);

    if (docFile && docFile.size > MAX_FILE_BYTES) {
        status.textContent = "File \"" + docFile.name + "\" exceeds the 25 MB upload limit.";
        status.classList.add("visible", "error");
        return;
    }

    let imageData = "";
    let fileData = "";
    let fileId = "";
    let fileName = "";
    let fileSize = 0;

    try {
        if (imageFile) {
            imageData = await compressImage(imageFile, 800, 0.75);
        }
        if (docFile) {
            fileName = docFile.name;
            fileSize = docFile.size;
            try {
                fileId = "file_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
                await storeUploadedFile(fileId, docFile);
            } catch (idbErr) {
                fileId = "";
                if (docFile.size <= 2 * 1024 * 1024) {
                    fileData = await readFileAsDataURL(docFile);
                } else {
                    throw idbErr;
                }
            }
        }
    } catch (err) {
        status.textContent = "Could not store the selected file. Please try another or smaller file.";
        status.classList.add("visible", "error");
        return;
    }

    const newProject = {
        title: String(formData.get("title") || "").trim(),
        abstract: String(formData.get("abstract") || "").trim(),
        department: String(formData.get("department") || "").trim(),
        technologies: String(formData.get("technologies") || "").trim(),
        category: String(formData.get("category") || "").trim(),
        imageData: imageData,
        fileName: fileName,
        fileSize: fileSize,
        fileId: fileId,
        fileData: fileData
    };

    const projects = loadProjects();
    projects.unshift(newProject);
    const saved = saveProjects(projects);

    if (!saved) {
        status.textContent = "Browser storage is full. Try a smaller file or clear old projects.";
        status.classList.add("visible", "error");
        return;
    }

    form.reset();
    imagePreview.src = "";
    imagePreview.classList.remove("visible");
    updateSelectedFileUI(null);
    clearSearch();
    renderSubmittedProjects();

    status.textContent = "Project \"" + newProject.title + "\" submitted and added to All Student Projects!";
    status.classList.add("visible");

    document.getElementById("projects").scrollIntoView({ behavior: "smooth" });
});

const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Mobile navigation toggle
(function initMobileMenu() {
    const menuToggle = document.getElementById("menuToggle");
    const navLinks = document.getElementById("navLinks");
    if (!menuToggle || !navLinks) {
        return;
    }

    function closeMenu() {
        navLinks.classList.remove("is-open");
        menuToggle.classList.remove("is-open");
        menuToggle.setAttribute("aria-expanded", "false");
    }

    menuToggle.addEventListener("click", function (event) {
        event.stopPropagation();
        const isOpen = navLinks.classList.toggle("is-open");
        menuToggle.classList.toggle("is-open", isOpen);
        menuToggle.setAttribute("aria-expanded", String(isOpen));
    });

    navLinks.querySelectorAll("a").forEach(function (link) {
        link.addEventListener("click", closeMenu);
    });

    document.addEventListener("click", function (event) {
        if (navLinks.classList.contains("is-open") && !event.target.closest(".navbar")) {
            closeMenu();
        }
    });

    window.addEventListener("resize", function () {
        if (window.innerWidth > 768) {
            closeMenu();
        }
    });
})();

// Scroll fade-in word & section animations
(function initScrollReveal() {
    const textTargets = document.querySelectorAll(
        "section:not(#home) .section-tag, section:not(#home) h2, section:not(#home) .section-description, footer"
    );
    const blockTargets = document.querySelectorAll(
        "section:not(#home) .search-container, section:not(#home) .category-card, section:not(#home) .featured-card, section:not(#home) .submit-form"
    );

    function splitIntoWords(el) {
        if (el.dataset.wordsSplit === "true") {
            return;
        }
        el.dataset.wordsSplit = "true";
        el.classList.add("reveal-text");
        const rawText = el.textContent.trim();
        const words = rawText.split(/\s+/).filter(Boolean);
        el.textContent = "";
        words.forEach(function (word, index) {
            const span = document.createElement("span");
            span.className = "reveal-word";
            span.textContent = word;
            span.style.setProperty("--word-delay", Math.min(index * 45, 700) + "ms");
            el.appendChild(span);
            if (index < words.length - 1) {
                el.appendChild(document.createTextNode(" "));
            }
        });
    }

    textTargets.forEach(splitIntoWords);

    blockTargets.forEach(function (el) {
        el.classList.add("reveal-block");
        const parent = el.parentElement;
        if (parent && (parent.classList.contains("category-container") || parent.classList.contains("featured-container"))) {
            const index = Array.prototype.indexOf.call(parent.children, el);
            el.style.setProperty("--block-delay", Math.min(index * 85, 500) + "ms");
        }
    });

    if (prefersReducedMotion || !("IntersectionObserver" in window)) {
        textTargets.forEach(function (el) { el.classList.add("is-visible"); });
        blockTargets.forEach(function (el) { el.classList.add("is-visible"); });
        return;
    }

    const observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
            if (entry.isIntersecting) {
                entry.target.classList.add("is-visible");
                observer.unobserve(entry.target);
            }
        });
    }, {
        threshold: 0.01,
        rootMargin: "0px 0px -10px 0px"
    });

    textTargets.forEach(function (el) { observer.observe(el); });
    blockTargets.forEach(function (el) { observer.observe(el); });

    // Reveal anything already above or inside the viewport on fast scroll / anchor jumps
    function revealInOrAboveViewport() {
        const viewBottom = window.innerHeight || document.documentElement.clientHeight;
        document.querySelectorAll(".reveal-text:not(.is-visible), .reveal-block:not(.is-visible)").forEach(function (el) {
            if (el.getBoundingClientRect().top <= viewBottom + 40) {
                el.classList.add("is-visible");
                observer.unobserve(el);
            }
        });
    }

    revealInOrAboveViewport();
    window.addEventListener("scroll", revealInOrAboveViewport, { passive: true });
})();

// WebGL fluid ink trail cursor effect (HOME SECTION ONLY)
(function initFluidCursor() {
    if (prefersReducedMotion) {
        return;
    }

    const heroSection = document.getElementById("home");
    const canvas = document.getElementById("fluidCanvas");
    if (!heroSection || !canvas) {
        return;
    }

    const config = {
        SIM_RESOLUTION: 128,
        DYE_RESOLUTION: 1024,
        DENSITY_DISSIPATION: 2.2,
        VELOCITY_DISSIPATION: 1.8,
        PRESSURE: 0.15,
        PRESSURE_ITERATIONS: 16,
        CURL: 30,
        SPLAT_RADIUS: 0.22,
        SPLAT_FORCE: 5500,
        COLOR_UPDATE_SPEED: 8,
        TRANSPARENT: true
    };

    const params = {
        alpha: true,
        depth: false,
        stencil: false,
        antialias: false,
        preserveDrawingBuffer: false
    };

    let gl = canvas.getContext("webgl2", params);
    const isWebGL2 = Boolean(gl);
    if (!isWebGL2) {
        gl = canvas.getContext("webgl", params) || canvas.getContext("experimental-webgl", params);
    }
    if (!gl) {
        return;
    }

    let halfFloat = null;
    let supportLinearFiltering = null;

    if (isWebGL2) {
        gl.getExtension("EXT_color_buffer_float");
        supportLinearFiltering = gl.getExtension("OES_texture_float_linear");
    } else {
        halfFloat = gl.getExtension("OES_texture_half_float");
        supportLinearFiltering = gl.getExtension("OES_texture_half_float_linear");
    }

    gl.clearColor(0.0, 0.0, 0.0, 0.0);

    const halfFloatTexType = isWebGL2 ? gl.HALF_FLOAT : (halfFloat && halfFloat.HALF_FLOAT_OES);
    if (!halfFloatTexType) {
        return;
    }

    function supportRenderTextureFormat(internalFormat, format, type) {
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, 4, 4, 0, format, type, null);

        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);

        gl.deleteTexture(texture);
        gl.deleteFramebuffer(fbo);
        return status === gl.FRAMEBUFFER_COMPLETE;
    }

    function getSupportedFormat(internalFormat, format, type) {
        if (!supportRenderTextureFormat(internalFormat, format, type)) {
            if (isWebGL2) {
                if (internalFormat === gl.R16F) {
                    return getSupportedFormat(gl.RG16F, gl.RG, type);
                }
                if (internalFormat === gl.RG16F) {
                    return getSupportedFormat(gl.RGBA16F, gl.RGBA, type);
                }
            }
            return null;
        }
        return { internalFormat: internalFormat, format: format };
    }

    const formatRGBA = isWebGL2
        ? getSupportedFormat(gl.RGBA16F, gl.RGBA, halfFloatTexType)
        : getSupportedFormat(gl.RGBA, gl.RGBA, halfFloatTexType);
    const formatRG = isWebGL2
        ? getSupportedFormat(gl.RG16F, gl.RG, halfFloatTexType)
        : formatRGBA;
    const formatR = isWebGL2
        ? getSupportedFormat(gl.R16F, gl.RED, halfFloatTexType)
        : formatRGBA;

    if (!formatRGBA || !formatRG || !formatR) {
        return;
    }

    if (!supportLinearFiltering) {
        config.DYE_RESOLUTION = 512;
    }

    function compileShader(type, source) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        return shader;
    }

    function createProgram(vertexShader, fragmentShader) {
        const program = gl.createProgram();
        gl.attachShader(program, vertexShader);
        gl.attachShader(program, fragmentShader);
        gl.linkProgram(program);

        const uniforms = {};
        const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < count; i++) {
            const name = gl.getActiveUniform(program, i).name;
            uniforms[name] = gl.getUniformLocation(program, name);
        }
        return { program: program, uniforms: uniforms };
    }

    const baseVertexShader = compileShader(gl.VERTEX_SHADER, [
        "precision highp float;",
        "attribute vec2 aPosition;",
        "varying vec2 vUv;",
        "varying vec2 vL;",
        "varying vec2 vR;",
        "varying vec2 vT;",
        "varying vec2 vB;",
        "uniform vec2 texelSize;",
        "void main () {",
        "    vUv = aPosition * 0.5 + 0.5;",
        "    vL = vUv - vec2(texelSize.x, 0.0);",
        "    vR = vUv + vec2(texelSize.x, 0.0);",
        "    vT = vUv + vec2(0.0, texelSize.y);",
        "    vB = vUv - vec2(0.0, texelSize.y);",
        "    gl_Position = vec4(aPosition, 0.0, 1.0);",
        "}"
    ].join("\n"));

    const copyProgram = createProgram(baseVertexShader, compileShader(gl.FRAGMENT_SHADER, [
        "precision mediump float;",
        "precision mediump sampler2D;",
        "varying highp vec2 vUv;",
        "uniform sampler2D uTexture;",
        "void main () {",
        "    gl_FragColor = texture2D(uTexture, vUv);",
        "}"
    ].join("\n")));

    const clearProgram = createProgram(baseVertexShader, compileShader(gl.FRAGMENT_SHADER, [
        "precision mediump float;",
        "precision mediump sampler2D;",
        "varying highp vec2 vUv;",
        "uniform sampler2D uTexture;",
        "uniform float value;",
        "void main () {",
        "    gl_FragColor = value * texture2D(uTexture, vUv);",
        "}"
    ].join("\n")));

    const displayProgram = createProgram(baseVertexShader, compileShader(gl.FRAGMENT_SHADER, [
        "precision highp float;",
        "precision highp sampler2D;",
        "varying vec2 vUv;",
        "uniform sampler2D uTexture;",
        "void main () {",
        "    vec3 c = texture2D(uTexture, vUv).rgb;",
        "    c = clamp(c, 0.0, 1.0);",
        "    float a = max(c.r, max(c.g, c.b));",
        "    gl_FragColor = vec4(c * 0.88, clamp(a * 0.88, 0.0, 1.0));",
        "}"
    ].join("\n")));

    const splatProgram = createProgram(baseVertexShader, compileShader(gl.FRAGMENT_SHADER, [
        "precision highp float;",
        "precision highp sampler2D;",
        "varying vec2 vUv;",
        "uniform sampler2D uTarget;",
        "uniform float aspectRatio;",
        "uniform vec3 color;",
        "uniform vec2 point;",
        "uniform float radius;",
        "void main () {",
        "    vec2 p = vUv - point.xy;",
        "    p.x *= aspectRatio;",
        "    vec3 splat = exp(-dot(p, p) / radius) * color;",
        "    vec3 base = texture2D(uTarget, vUv).xyz;",
        "    gl_FragColor = vec4(base + splat, 1.0);",
        "}"
    ].join("\n")));

    const advectionProgram = createProgram(baseVertexShader, compileShader(gl.FRAGMENT_SHADER, [
        "precision highp float;",
        "precision highp sampler2D;",
        "varying vec2 vUv;",
        "uniform sampler2D uVelocity;",
        "uniform sampler2D uSource;",
        "uniform vec2 texelSize;",
        "uniform vec2 dyeTexelSize;",
        "uniform float dt;",
        "uniform float dissipation;",
        "vec4 bilerp (sampler2D sam, vec2 uv, vec2 tsize) {",
        "    vec2 st = uv / tsize - 0.5;",
        "    vec2 iuv = floor(st);",
        "    vec2 fuv = fract(st);",
        "    vec4 a = texture2D(sam, (iuv + vec2(0.5, 0.5)) * tsize);",
        "    vec4 b = texture2D(sam, (iuv + vec2(1.5, 0.5)) * tsize);",
        "    vec4 c = texture2D(sam, (iuv + vec2(0.5, 1.5)) * tsize);",
        "    vec4 d = texture2D(sam, (iuv + vec2(1.5, 1.5)) * tsize);",
        "    return mix(mix(a, b, fuv.x), mix(c, d, fuv.x), fuv.y);",
        "}",
        "void main () {",
        supportLinearFiltering
            ? "    vec2 coord = vUv - dt * texture2D(uVelocity, vUv).xy * texelSize;"
            : "    vec2 coord = vUv - dt * bilerp(uVelocity, vUv, texelSize).xy * texelSize;",
        supportLinearFiltering
            ? "    vec4 result = texture2D(uSource, coord);"
            : "    vec4 result = bilerp(uSource, coord, dyeTexelSize);",
        "    float decay = 1.0 + dissipation * dt;",
        "    gl_FragColor = result / decay;",
        "}"
    ].join("\n")));

    const divergenceProgram = createProgram(baseVertexShader, compileShader(gl.FRAGMENT_SHADER, [
        "precision mediump float;",
        "precision mediump sampler2D;",
        "varying highp vec2 vUv;",
        "varying highp vec2 vL;",
        "varying highp vec2 vR;",
        "varying highp vec2 vT;",
        "varying highp vec2 vB;",
        "uniform sampler2D uVelocity;",
        "void main () {",
        "    float L = texture2D(uVelocity, vL).x;",
        "    float R = texture2D(uVelocity, vR).x;",
        "    float T = texture2D(uVelocity, vT).y;",
        "    float B = texture2D(uVelocity, vB).y;",
        "    vec2 C = texture2D(uVelocity, vUv).xy;",
        "    if (vL.x < 0.0) { L = -C.x; }",
        "    if (vR.x > 1.0) { R = -C.x; }",
        "    if (vT.y > 1.0) { T = -C.y; }",
        "    if (vB.y < 0.0) { B = -C.y; }",
        "    float div = 0.5 * (R - L + T - B);",
        "    gl_FragColor = vec4(div, 0.0, 0.0, 1.0);",
        "}"
    ].join("\n")));

    const curlProgram = createProgram(baseVertexShader, compileShader(gl.FRAGMENT_SHADER, [
        "precision mediump float;",
        "precision mediump sampler2D;",
        "varying highp vec2 vUv;",
        "varying highp vec2 vL;",
        "varying highp vec2 vR;",
        "varying highp vec2 vT;",
        "varying highp vec2 vB;",
        "uniform sampler2D uVelocity;",
        "void main () {",
        "    float L = texture2D(uVelocity, vL).y;",
        "    float R = texture2D(uVelocity, vR).y;",
        "    float T = texture2D(uVelocity, vT).x;",
        "    float B = texture2D(uVelocity, vB).x;",
        "    float vorticity = R - L - T + B;",
        "    gl_FragColor = vec4(0.5 * vorticity, 0.0, 0.0, 1.0);",
        "}"
    ].join("\n")));

    const vorticityProgram = createProgram(baseVertexShader, compileShader(gl.FRAGMENT_SHADER, [
        "precision highp float;",
        "precision highp sampler2D;",
        "varying vec2 vUv;",
        "varying vec2 vL;",
        "varying vec2 vR;",
        "varying vec2 vT;",
        "varying vec2 vB;",
        "uniform sampler2D uVelocity;",
        "uniform sampler2D uCurl;",
        "uniform float curl;",
        "uniform float dt;",
        "void main () {",
        "    float L = texture2D(uCurl, vL).x;",
        "    float R = texture2D(uCurl, vR).x;",
        "    float T = texture2D(uCurl, vT).x;",
        "    float B = texture2D(uCurl, vB).x;",
        "    float C = texture2D(uCurl, vUv).x;",
        "    vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));",
        "    force /= length(force) + 0.0001;",
        "    force *= curl * C;",
        "    force.y *= -1.0;",
        "    vec2 velocity = texture2D(uVelocity, vUv).xy;",
        "    velocity += force * dt;",
        "    velocity = min(max(velocity, -1000.0), 1000.0);",
        "    gl_FragColor = vec4(velocity, 0.0, 1.0);",
        "}"
    ].join("\n")));

    const pressureProgram = createProgram(baseVertexShader, compileShader(gl.FRAGMENT_SHADER, [
        "precision mediump float;",
        "precision mediump sampler2D;",
        "varying highp vec2 vUv;",
        "varying highp vec2 vL;",
        "varying highp vec2 vR;",
        "varying highp vec2 vT;",
        "varying highp vec2 vB;",
        "uniform sampler2D uPressure;",
        "uniform sampler2D uDivergence;",
        "void main () {",
        "    float L = texture2D(uPressure, vL).x;",
        "    float R = texture2D(uPressure, vR).x;",
        "    float T = texture2D(uPressure, vT).x;",
        "    float B = texture2D(uPressure, vB).x;",
        "    float divergence = texture2D(uDivergence, vUv).x;",
        "    float pressure = (L + R + B + T - divergence) * 0.25;",
        "    gl_FragColor = vec4(pressure, 0.0, 0.0, 1.0);",
        "}"
    ].join("\n")));

    const gradientSubtractProgram = createProgram(baseVertexShader, compileShader(gl.FRAGMENT_SHADER, [
        "precision mediump float;",
        "precision mediump sampler2D;",
        "varying highp vec2 vUv;",
        "varying highp vec2 vL;",
        "varying highp vec2 vR;",
        "varying highp vec2 vT;",
        "varying highp vec2 vB;",
        "uniform sampler2D uPressure;",
        "uniform sampler2D uVelocity;",
        "void main () {",
        "    float L = texture2D(uPressure, vL).x;",
        "    float R = texture2D(uPressure, vR).x;",
        "    float T = texture2D(uPressure, vT).x;",
        "    float B = texture2D(uPressure, vB).x;",
        "    vec2 velocity = texture2D(uVelocity, vUv).xy;",
        "    velocity.xy -= vec2(R - L, T - B);",
        "    gl_FragColor = vec4(velocity, 0.0, 1.0);",
        "}"
    ].join("\n")));

    // Fullscreen quad buffer
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);

    function blit(target, clear) {
        if (target == null) {
            gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        } else {
            gl.viewport(0, 0, target.width, target.height);
            gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
        }
        if (clear) {
            gl.clearColor(0.0, 0.0, 0.0, 0.0);
            gl.clear(gl.COLOR_BUFFER_BIT);
        }
        gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }

    function createFBO(w, h, internalFormat, format, type, param) {
        gl.activeTexture(gl.TEXTURE0);
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, param);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, param);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, format, type, null);

        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        gl.viewport(0, 0, w, h);
        gl.clear(gl.COLOR_BUFFER_BIT);

        return {
            texture: texture,
            fbo: fbo,
            width: w,
            height: h,
            texelSizeX: 1.0 / w,
            texelSizeY: 1.0 / h,
            attach: function (id) {
                gl.activeTexture(gl.TEXTURE0 + id);
                gl.bindTexture(gl.TEXTURE_2D, texture);
                return id;
            }
        };
    }

    function createDoubleFBO(w, h, internalFormat, format, type, param) {
        let fbo1 = createFBO(w, h, internalFormat, format, type, param);
        let fbo2 = createFBO(w, h, internalFormat, format, type, param);
        return {
            width: w,
            height: h,
            texelSizeX: fbo1.texelSizeX,
            texelSizeY: fbo1.texelSizeY,
            get read() { return fbo1; },
            set read(value) { fbo1 = value; },
            get write() { return fbo2; },
            set write(value) { fbo2 = value; },
            swap: function () {
                const temp = fbo1;
                fbo1 = fbo2;
                fbo2 = temp;
            }
        };
    }

    function resizeFBO(target, w, h, internalFormat, format, type, param) {
        const newFBO = createFBO(w, h, internalFormat, format, type, param);
        gl.useProgram(copyProgram.program);
        gl.uniform1i(copyProgram.uniforms.uTexture, target.attach(0));
        blit(newFBO, false);
        return newFBO;
    }

    function resizeDoubleFBO(target, w, h, internalFormat, format, type, param) {
        if (target.width === w && target.height === h) {
            return target;
        }
        target.read = resizeFBO(target.read, w, h, internalFormat, format, type, param);
        target.write = createFBO(w, h, internalFormat, format, type, param);
        target.width = w;
        target.height = h;
        target.texelSizeX = 1.0 / w;
        target.texelSizeY = 1.0 / h;
        return target;
    }

    function getResolution(resolution) {
        let aspectRatio = gl.drawingBufferWidth / Math.max(1, gl.drawingBufferHeight);
        if (aspectRatio < 1) {
            aspectRatio = 1.0 / aspectRatio;
        }
        const min = Math.round(resolution);
        const max = Math.round(resolution * aspectRatio);
        if (gl.drawingBufferWidth > gl.drawingBufferHeight) {
            return { width: max, height: min };
        }
        return { width: min, height: max };
    }

    let dye = null;
    let velocity = null;
    let divergence = null;
    let curl = null;
    let pressure = null;

    function initFramebuffers() {
        const simRes = getResolution(config.SIM_RESOLUTION);
        const dyeRes = getResolution(config.DYE_RESOLUTION);
        const filtering = supportLinearFiltering ? gl.LINEAR : gl.NEAREST;

        gl.disable(gl.BLEND);

        if (dye == null) {
            dye = createDoubleFBO(dyeRes.width, dyeRes.height, formatRGBA.internalFormat, formatRGBA.format, halfFloatTexType, filtering);
        } else {
            dye = resizeDoubleFBO(dye, dyeRes.width, dyeRes.height, formatRGBA.internalFormat, formatRGBA.format, halfFloatTexType, filtering);
        }

        if (velocity == null) {
            velocity = createDoubleFBO(simRes.width, simRes.height, formatRG.internalFormat, formatRG.format, halfFloatTexType, filtering);
        } else {
            velocity = resizeDoubleFBO(velocity, simRes.width, simRes.height, formatRG.internalFormat, formatRG.format, halfFloatTexType, filtering);
        }

        divergence = createFBO(simRes.width, simRes.height, formatR.internalFormat, formatR.format, halfFloatTexType, gl.NEAREST);
        curl = createFBO(simRes.width, simRes.height, formatR.internalFormat, formatR.format, halfFloatTexType, gl.NEAREST);
        pressure = createDoubleFBO(simRes.width, simRes.height, formatR.internalFormat, formatR.format, halfFloatTexType, gl.NEAREST);
    }

    function resizeCanvas() {
        const rect = heroSection.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const width = Math.max(1, Math.floor(rect.width * dpr));
        const height = Math.max(1, Math.floor(rect.height * dpr));
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
            return true;
        }
        return false;
    }

    const palette = [
        { r: 0.0, g: 0.92, b: 0.62 },
        { r: 0.0, g: 0.78, b: 0.55 },
        { r: 0.72, g: 0.98, b: 0.48 },
        { r: 0.08, g: 0.88, b: 0.82 },
        { r: 0.46, g: 0.95, b: 0.58 }
    ];
    let paletteIndex = 0;

    function generateColor() {
        const base = palette[paletteIndex % palette.length];
        paletteIndex += 1;
        return {
            r: base.r * 0.42,
            g: base.g * 0.42,
            b: base.b * 0.42
        };
    }

    function correctRadius(radius) {
        const aspectRatio = canvas.width / Math.max(1, canvas.height);
        return aspectRatio > 1 ? radius * aspectRatio : radius;
    }

    function splat(x, y, dx, dy, color) {
        gl.useProgram(splatProgram.program);
        gl.uniform1i(splatProgram.uniforms.uTarget, velocity.read.attach(0));
        gl.uniform1f(splatProgram.uniforms.aspectRatio, canvas.width / Math.max(1, canvas.height));
        gl.uniform2f(splatProgram.uniforms.point, x, y);
        gl.uniform3f(splatProgram.uniforms.color, dx, dy, 0.0);
        gl.uniform1f(splatProgram.uniforms.radius, correctRadius(config.SPLAT_RADIUS / 100.0));
        blit(velocity.write, false);
        velocity.swap();

        gl.uniform1i(splatProgram.uniforms.uTarget, dye.read.attach(0));
        gl.uniform3f(splatProgram.uniforms.color, color.r, color.g, color.b);
        blit(dye.write, false);
        dye.swap();
    }

    function step(dt) {
        gl.disable(gl.BLEND);

        gl.useProgram(curlProgram.program);
        gl.uniform2f(curlProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
        gl.uniform1i(curlProgram.uniforms.uVelocity, velocity.read.attach(0));
        blit(curl, false);

        gl.useProgram(vorticityProgram.program);
        gl.uniform2f(vorticityProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
        gl.uniform1i(vorticityProgram.uniforms.uVelocity, velocity.read.attach(0));
        gl.uniform1i(vorticityProgram.uniforms.uCurl, curl.attach(1));
        gl.uniform1f(vorticityProgram.uniforms.curl, config.CURL);
        gl.uniform1f(vorticityProgram.uniforms.dt, dt);
        blit(velocity.write, false);
        velocity.swap();

        gl.useProgram(divergenceProgram.program);
        gl.uniform2f(divergenceProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
        gl.uniform1i(divergenceProgram.uniforms.uVelocity, velocity.read.attach(0));
        blit(divergence, false);

        gl.useProgram(clearProgram.program);
        gl.uniform1i(clearProgram.uniforms.uTexture, pressure.read.attach(0));
        gl.uniform1f(clearProgram.uniforms.value, config.PRESSURE);
        blit(pressure.write, false);
        pressure.swap();

        gl.useProgram(pressureProgram.program);
        gl.uniform2f(pressureProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
        gl.uniform1i(pressureProgram.uniforms.uDivergence, divergence.attach(0));
        for (let i = 0; i < config.PRESSURE_ITERATIONS; i++) {
            gl.uniform1i(pressureProgram.uniforms.uPressure, pressure.read.attach(1));
            blit(pressure.write, false);
            pressure.swap();
        }

        gl.useProgram(gradientSubtractProgram.program);
        gl.uniform2f(gradientSubtractProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
        gl.uniform1i(gradientSubtractProgram.uniforms.uPressure, pressure.read.attach(0));
        gl.uniform1i(gradientSubtractProgram.uniforms.uVelocity, velocity.read.attach(1));
        blit(velocity.write, false);
        velocity.swap();

        gl.useProgram(advectionProgram.program);
        gl.uniform2f(advectionProgram.uniforms.texelSize, velocity.texelSizeX, velocity.texelSizeY);
        if (!supportLinearFiltering) {
            gl.uniform2f(advectionProgram.uniforms.dyeTexelSize, velocity.texelSizeX, velocity.texelSizeY);
        }
        const velocityId = velocity.read.attach(0);
        gl.uniform1i(advectionProgram.uniforms.uVelocity, velocityId);
        gl.uniform1i(advectionProgram.uniforms.uSource, velocityId);
        gl.uniform1f(advectionProgram.uniforms.dt, dt);
        gl.uniform1f(advectionProgram.uniforms.dissipation, config.VELOCITY_DISSIPATION);
        blit(velocity.write, false);
        velocity.swap();

        if (!supportLinearFiltering) {
            gl.uniform2f(advectionProgram.uniforms.dyeTexelSize, dye.texelSizeX, dye.texelSizeY);
        }
        gl.uniform1i(advectionProgram.uniforms.uVelocity, velocity.read.attach(0));
        gl.uniform1i(advectionProgram.uniforms.uSource, dye.read.attach(1));
        gl.uniform1f(advectionProgram.uniforms.dissipation, config.DENSITY_DISSIPATION);
        blit(dye.write, false);
        dye.swap();
    }

    function render() {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.enable(gl.BLEND);
        gl.useProgram(displayProgram.program);
        gl.uniform1i(displayProgram.uniforms.uTexture, dye.read.attach(0));
        blit(null, true);
    }

    const pointer = {
        texcoordX: 0,
        texcoordY: 0,
        prevTexcoordX: 0,
        prevTexcoordY: 0,
        deltaX: 0,
        deltaY: 0,
        moved: false,
        initialized: false,
        color: generateColor()
    };

    function getHeroCoords(clientX, clientY) {
        const rect = heroSection.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
            return null;
        }
        return {
            x: (clientX - rect.left) / rect.width,
            y: 1.0 - (clientY - rect.top) / rect.height
        };
    }

    function updatePointerMove(clientX, clientY) {
        const coords = getHeroCoords(clientX, clientY);
        if (!coords) {
            return;
        }

        if (!pointer.initialized) {
            pointer.initialized = true;
            pointer.prevTexcoordX = coords.x;
            pointer.prevTexcoordY = coords.y;
            pointer.texcoordX = coords.x;
            pointer.texcoordY = coords.y;
            return;
        }

        pointer.prevTexcoordX = pointer.texcoordX;
        pointer.prevTexcoordY = pointer.texcoordY;
        pointer.texcoordX = coords.x;
        pointer.texcoordY = coords.y;

        const aspectRatio = canvas.width / Math.max(1, canvas.height);
        let dx = pointer.texcoordX - pointer.prevTexcoordX;
        let dy = pointer.texcoordY - pointer.prevTexcoordY;
        if (aspectRatio < 1) {
            dx *= aspectRatio;
        } else {
            dy /= aspectRatio;
        }

        pointer.deltaX = dx;
        pointer.deltaY = dy;
        pointer.moved = Math.abs(dx) > 0 || Math.abs(dy) > 0;
    }

    function triggerClickBurst(clientX, clientY) {
        const coords = getHeroCoords(clientX, clientY);
        if (!coords) {
            return;
        }
        const c = generateColor();
        const burstColor = { r: c.r * 2.2, g: c.g * 2.2, b: c.b * 2.2 };
        const dx = 12 * (Math.random() - 0.5);
        const dy = 24 * (Math.random() - 0.5);
        splat(coords.x, coords.y, dx, dy, burstColor);
    }

    heroSection.addEventListener("mousemove", function (event) {
        updatePointerMove(event.clientX, event.clientY);
    }, { passive: true });

    heroSection.addEventListener("mouseleave", function () {
        pointer.initialized = false;
        pointer.moved = false;
    }, { passive: true });

    heroSection.addEventListener("mousedown", function (event) {
        triggerClickBurst(event.clientX, event.clientY);
    }, { passive: true });

    heroSection.addEventListener("touchmove", function (event) {
        if (event.touches.length > 0) {
            updatePointerMove(event.touches[0].clientX, event.touches[0].clientY);
        }
    }, { passive: true });

    heroSection.addEventListener("touchstart", function (event) {
        if (event.touches.length > 0) {
            pointer.initialized = false;
            updatePointerMove(event.touches[0].clientX, event.touches[0].clientY);
            triggerClickBurst(event.touches[0].clientX, event.touches[0].clientY);
        }
    }, { passive: true });

    resizeCanvas();
    initFramebuffers();

    let lastTime = Date.now();
    let colorTimer = 0;
    let isHeroVisible = true;
    let rafId = null;

    function frame() {
        if (!isHeroVisible) {
            rafId = null;
            return;
        }

        const now = Date.now();
        let dt = (now - lastTime) / 1000;
        dt = Math.min(dt, 0.016666);
        lastTime = now;

        if (resizeCanvas()) {
            initFramebuffers();
        }

        colorTimer += dt * config.COLOR_UPDATE_SPEED;
        if (colorTimer >= 1) {
            colorTimer = colorTimer % 1;
            pointer.color = generateColor();
        }

        if (pointer.moved) {
            pointer.moved = false;
            splat(
                pointer.texcoordX,
                pointer.texcoordY,
                pointer.deltaX * config.SPLAT_FORCE,
                pointer.deltaY * config.SPLAT_FORCE,
                pointer.color
            );
        }

        step(dt);
        render();
        rafId = requestAnimationFrame(frame);
    }

    if ("IntersectionObserver" in window) {
        const heroObserver = new IntersectionObserver(function (entries) {
            const visible = entries.some(function (entry) { return entry.isIntersecting; });
            isHeroVisible = visible;
            if (visible && rafId === null) {
                lastTime = Date.now();
                rafId = requestAnimationFrame(frame);
            }
        }, { threshold: 0.01 });
        heroObserver.observe(heroSection);
    }

    rafId = requestAnimationFrame(frame);
})();

renderSubmittedProjects();
