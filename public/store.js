const products = document.getElementById("products");
const productTemplate = document.getElementById("product-template");
const catalogStatus = document.getElementById("catalog-status");
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function renderProduct(item) {
  const product = productTemplate.content.cloneNode(true);
  product.querySelector("h3").textContent = item.name.trim();
  product.querySelector(".product-price").textContent = currency.format(item.priceCents / 100);
  const description = product.querySelector(".product-description");
  description.textContent = item.description?.trim() ?? "";
  description.hidden = !description.textContent;

  if (item.image?.trim()) {
    const photo = product.querySelector("img");
    const placeholder = product.querySelector(".product-media span");
    photo.alt = item.imageAlt?.trim() || item.name.trim();
    photo.hidden = false;
    photo.addEventListener("load", () => {
      photo.classList.add("is-loaded");
      placeholder.hidden = true;
    }, { once: true });
    photo.src = item.image.trim();
  }

  products.append(product);
}

async function loadCatalog() {
  try {
    const response = await fetch("/store-items.json");
    if (!response.ok) throw new Error("Could not load the catalog.");
    const items = await response.json();
    const published = items.filter((item) =>
      item?.published === true && typeof item.name === "string" && item.name.trim()
      && Number.isSafeInteger(item.priceCents) && item.priceCents > 0,
    );

    if (!published.length) return;
    published.forEach(renderProduct);
    products.hidden = false;
    catalogStatus.hidden = true;
  } catch {
    catalogStatus.textContent = "The catalog is temporarily unavailable. Please check back soon.";
  }
}

loadCatalog();
