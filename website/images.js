// Some browsers prefetch native lazy images several screens in advance.
export function loadNearby(images) {
  const load = (image) => { if (!image.src) image.src = image.dataset.src; };
  if (!("IntersectionObserver" in window)) return images.forEach(load);
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      load(target);
    }
  }, { rootMargin: "440px 0px" });
  images.forEach((image) => observer.observe(image));
}
