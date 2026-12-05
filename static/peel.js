const toggle = document.querySelector("#peel-toggle");
const main = document.querySelector("main");
const toolbar = document.querySelector(".peel-toolbar");
const hint = document.querySelector("#peel-status");
const candidates = [...main.querySelectorAll(
  ".hero-content > h1, .hero-content > p, .hero-content > a, .hero-image, " +
  "section > .container > h2, section > .container > p, .about-content > p, " +
  ".interest-category > h3, .interest-item, .project-card, .contact-links"
)];
let world = null;
let drag = null;

function finishDrag(event) {
  if (!drag || (event && event.pointerId !== drag.id)) return;
  const previous = drag;
  drag = null;
  Matter.Composite.remove(world.engine.world, previous.joint);
  if (previous.piece.hasPointerCapture(previous.id)) {
    previous.piece.releasePointerCapture(previous.id);
  }
}

function restore() {
  if (!world) return;
  finishDrag();
  cancelAnimationFrame(world.frame);
  for (const item of world.items) {
    if (item.visibility) item.original.style.visibility = item.visibility;
    else item.original.style.removeProperty("visibility");
  }
  world.stage.remove();
  Matter.Engine.clear(world.engine);
  world = null;
  document.body.classList.remove("peeled");
  toggle.textContent = "Отклеить страницу";
  toggle.setAttribute("aria-pressed", "false");
  hint.textContent = "Отклейте страницу. Хватайте элементы и бросайте их друг в друга.";
}

function render(time) {
  if (!world) return;
  if (!document.hidden) {
    world.elapsed += Math.min(time - world.last, 50);
    while (world.elapsed >= 1000 / 60) {
      Matter.Engine.update(world.engine, 1000 / 60);
      world.elapsed -= 1000 / 60;
    }
    for (const { piece, body, width, height } of world.items) {
      piece.style.transform = "translate(" + (body.position.x - width / 2) + "px," +
        (body.position.y - height / 2) + "px) rotate(" + body.angle + "rad)";
    }
  }
  world.last = time;
  world.frame = requestAnimationFrame(render);
}

function start() {
  const top = Math.ceil(toolbar.offsetTop + toolbar.offsetHeight);
  const width = document.documentElement.clientWidth;
  const height = Math.max(window.innerHeight, main.getBoundingClientRect().bottom + window.scrollY) - top;
  if (height < 100) return;
  const available = candidates.map(original => ({ original, rect: original.getBoundingClientRect() }))
    .filter(({ rect }) => rect.width > 0 && rect.height > 0);
  if (!available.length) {
    hint.textContent = "Прокрутите к тексту или картинкам и попробуйте ещё раз.";
    return;
  }
  const stage = document.createElement("div");
  stage.className = "peel-stage";
  stage.style.top = top + "px";
  stage.style.height = height + "px";
  stage.setAttribute("aria-label", "Элементы в невесомости. Перетаскивайте или толкайте стрелками.");
  const engine = Matter.Engine.create();
  engine.gravity.scale = 0;
  world = { stage, engine, items: [], frame: 0, last: performance.now(), elapsed: 0 };
  document.body.append(stage);
  const walls = [
    Matter.Bodies.rectangle(width / 2, -50, width + 200, 100, { isStatic: true }),
    Matter.Bodies.rectangle(width / 2, height + 50, width + 200, 100, { isStatic: true }),
    Matter.Bodies.rectangle(-50, height / 2, 100, height, { isStatic: true }),
    Matter.Bodies.rectangle(width + 50, height / 2, 100, height, { isStatic: true })
  ];
  Matter.Composite.add(engine.world, walls);
  for (const { original, rect } of available) {
    const scale = Math.min(1, width * 0.65 / rect.width, window.innerHeight * 0.65 / rect.height);
    const w = rect.width * scale;
    const h = rect.height * scale;
    const piece = document.createElement("div");
    piece.className = "peel-piece";
    piece.tabIndex = 0;
    piece.style.width = w + "px";
    piece.style.height = h + "px";
    const copy = original.cloneNode(true);
    for (const element of [copy, ...copy.querySelectorAll("*")]) {
      element.removeAttribute("id");
      element.removeAttribute("for");
      element.removeAttribute("name");
      if (element.matches("a, button, input, summary, [tabindex]")) element.tabIndex = -1;
    }
    const computed = getComputedStyle(original);
    Object.assign(copy.style, {
      width: rect.width + "px", height: rect.height + "px",
      margin: "0", font: computed.font, color: computed.color,
      display: computed.display, visibility: "visible",
      transform: "scale(" + scale + ")", transformOrigin: "top left",
      pointerEvents: "none"
    });
    piece.append(copy);
    stage.append(piece);
    const x = Math.max(w / 2 + 5, Math.min(width - w / 2 - 5, rect.left + w / 2));
    const y = Math.max(h / 2 + 5, Math.min(height - h / 2 - 5, rect.top + window.scrollY - top + h / 2));
    const body = Matter.Bodies.rectangle(x, y, w, h, {
      restitution: 0.8, friction: 0.01, frictionAir: 0.0015
    });
    Matter.Body.setVelocity(body, { x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2 });
    Matter.Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.008);
    const item = { original, visibility: original.style.visibility, piece, body, width: w, height: h };
    world.items.push(item);
    original.style.visibility = "hidden";
    Matter.Composite.add(engine.world, body);
    piece.addEventListener("pointerdown", event => {
      if (drag || event.button !== 0) return;
      const bounds = stage.getBoundingClientRect();
      const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
      const joint = Matter.Constraint.create({
        pointA: point, bodyB: body,
        pointB: { x: point.x - body.position.x, y: point.y - body.position.y },
        stiffness: 0.12, damping: 0.12, length: 0
      });
      Matter.Composite.add(engine.world, joint);
      drag = { piece, id: event.pointerId, joint };
      piece.setPointerCapture(event.pointerId);
      piece.focus({ preventScroll: true });
      event.preventDefault();
    });
    piece.addEventListener("keydown", event => {
      const direction = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2] }[event.key];
      if (!direction) return;
      event.preventDefault();
      Matter.Body.setVelocity(body, { x: body.velocity.x + direction[0], y: body.velocity.y + direction[1] });
    });
  }
  stage.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    const bounds = stage.getBoundingClientRect();
    drag.joint.pointA = {
      x: Math.max(0, Math.min(bounds.width, event.clientX - bounds.left)),
      y: Math.max(0, Math.min(bounds.height, event.clientY - bounds.top))
    };
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) stage.addEventListener(type, finishDrag);
  document.body.classList.add("peeled");
  toggle.textContent = "Собрать обратно";
  toggle.setAttribute("aria-pressed", "true");
  hint.textContent = "Потяните и отпустите. Стрелки на клавиатуре тоже дают толчок.";
  world.frame = requestAnimationFrame(render);
}

if (window.Matter) {
  toggle.disabled = false;
  toggle.addEventListener("click", () => world ? restore() : start());
} else {
  hint.textContent = "Не удалось загрузить физику. Обновите страницу.";
}
window.addEventListener("resize", restore);
window.addEventListener("pagehide", restore);
window.addEventListener("keydown", event => {
  if (event.key === "Escape") restore();
});
