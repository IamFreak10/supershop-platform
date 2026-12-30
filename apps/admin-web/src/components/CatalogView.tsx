'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ApiClientError, adminApi, type RequestContext } from '../lib/api';
import { formatMoneyDecimal, hasPermission, slugify } from '../lib/format';
import type {
  Branch,
  BranchProductRow,
  Category,
  ProductDetail,
  ProductSummary,
} from '../lib/types';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ImagePlaceholderIcon,
  PlusIcon,
  TrashIcon,
  UploadIcon,
} from './Icons';
import { ActiveBadge } from './StatusBadge';

const MAX_IMAGES = 6;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function CatalogView({
  ctx,
  permissions,
  activeBranch,
  categories,
  products,
  branchProducts,
  onReload,
  onNotify,
}: {
  ctx: RequestContext;
  permissions: readonly string[];
  activeBranch: Branch | null;
  categories: Category[];
  products: ProductSummary[];
  branchProducts: BranchProductRow[];
  onReload: () => Promise<void>;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}) {
  const canUpdate = hasPermission(permissions, 'product.update');

  const [subTab, setSubTab] = useState<'products' | 'categories' | 'pricing'>('products');
  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(true);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ProductDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  // Create product modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSlug, setNewSlug] = useState('');
  const [newSlugTouched, setNewSlugTouched] = useState(false);
  const [newBrand, setNewBrand] = useState('');
  const [newBaseUnit, setNewBaseUnit] = useState('pack');
  const [newDesc, setNewDesc] = useState('');
  const [newCatIds, setNewCatIds] = useState<string[]>([]);

  // Edit product fields
  const [editName, setEditName] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editBaseUnit, setEditBaseUnit] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [editCatIds, setEditCatIds] = useState<string[]>([]);

  // Variant form
  const [varSku, setVarSku] = useState('');
  const [varName, setVarName] = useState('');
  const [varValue, setVarValue] = useState('1.000');
  const [varLabel, setVarLabel] = useState('pcs');

  // Category form
  const [catName, setCatName] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catSort, setCatSort] = useState('0');

  // Branch pricing form
  const [priceProdId, setPriceProdId] = useState('');
  const [priceVarId, setPriceVarId] = useState('');
  const [priceSelling, setPriceSelling] = useState('');
  const [priceCompare, setPriceCompare] = useState('');
  const [priceAvail, setPriceAvail] = useState(true);
  const [priceSellable, setPriceSellable] = useState(true);

  const loadDetail = useCallback(
    async (productId: string) => {
      setDetailLoading(true);
      try {
        const res = await adminApi.getProduct(ctx, productId);
        setDetail(res);
        setEditName(res.name);
        setEditBrand(res.brand ?? '');
        setEditBaseUnit(res.baseUnit);
        setEditDesc(res.description ?? '');
        setEditActive(res.isActive);
        setEditCatIds(res.categoryIds);
      } catch (err) {
        onNotify(
          'error',
          err instanceof ApiClientError ? err.message : 'Failed to load product details.',
        );
      } finally {
        setDetailLoading(false);
      }
    },
    [ctx, onNotify],
  );

  useEffect(() => {
    if (selectedProductId) {
      void loadDetail(selectedProductId);
    } else {
      setDetail(null);
    }
  }, [selectedProductId, loadDetail]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((product) => {
      if (!showInactive && !product.isActive) return false;
      if (!q) return true;
      return (
        product.name.toLowerCase().includes(q) ||
        product.slug.toLowerCase().includes(q) ||
        (product.brand ?? '').toLowerCase().includes(q) ||
        product.variants.some((v) => v.sku.toLowerCase().includes(q))
      );
    });
  }, [products, search, showInactive]);

  const selectedPriceProduct = products.find((p) => p.id === priceProdId) ?? null;

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await adminApi.createProduct(ctx, {
        name: newName.trim(),
        slug: (newSlug.trim() || slugify(newName)).toLowerCase(),
        brand: newBrand.trim() || null,
        baseUnit: newBaseUnit.trim() || 'piece',
        description: newDesc.trim() || null,
        isActive: true,
        categoryIds: newCatIds,
      });
      setCreateOpen(false);
      setNewName('');
      setNewSlug('');
      setNewSlugTouched(false);
      setNewBrand('');
      setNewDesc('');
      setNewCatIds([]);
      await onReload();
      setSelectedProductId(created.id);
      onNotify('success', `Created product "${created.name}".`);
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Unable to create product.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setBusy(true);
    try {
      await adminApi.updateProduct(ctx, detail.id, {
        name: editName.trim(),
        brand: editBrand.trim() || null,
        baseUnit: editBaseUnit.trim(),
        description: editDesc.trim() || null,
        isActive: editActive,
        categoryIds: editCatIds,
      });
      await Promise.all([onReload(), loadDetail(detail.id)]);
      onNotify('success', `Saved changes to "${editName.trim()}".`);
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Unable to save product.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateVariant = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setBusy(true);
    try {
      await adminApi.createVariant(ctx, detail.id, {
        sku: varSku.trim(),
        variantName: varName.trim(),
        unitValue: varValue.trim(),
        unitLabel: varLabel.trim(),
      });
      setVarSku('');
      setVarName('');
      setVarValue('1.000');
      setVarLabel('pcs');
      await Promise.all([onReload(), loadDetail(detail.id)]);
      onNotify('success', 'Variant added.');
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Unable to add variant.');
    } finally {
      setBusy(false);
    }
  };

  const handleImageUpload = async (file: File | undefined) => {
    if (!detail || !file) return;
    if (!ALLOWED_MIME.has(file.type)) {
      onNotify('error', 'Choose a JPEG, PNG, or WEBP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onNotify('error', 'Image must be 5 MB or smaller.');
      return;
    }
    if (detail.images.length >= MAX_IMAGES) {
      onNotify('error', `A product can have at most ${MAX_IMAGES} images.`);
      return;
    }

    setBusy(true);
    try {
      const signed = await adminApi.createUploadUrl(ctx, {
        fileName: file.name,
        contentType: file.type as 'image/jpeg' | 'image/png' | 'image/webp',
        sizeBytes: file.size,
      });
      await adminApi.uploadFileToSignedUrl(signed, file);
      const updatedImages = await adminApi.addProductImage(ctx, detail.id, {
        imageKey: signed.objectKey,
      });
      setDetail((curr) =>
        curr
          ? { ...curr, images: updatedImages, imageUrl: updatedImages[0]?.imageUrl ?? null }
          : curr,
      );
      await onReload();
      onNotify('success', 'Image uploaded and added to gallery.');
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Image upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleMoveImage = async (index: number, delta: -1 | 1) => {
    if (!detail) return;
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= detail.images.length) return;
    const reordered = [...detail.images];
    const [moved] = reordered.splice(index, 1);
    if (!moved) return;
    reordered.splice(nextIndex, 0, moved);

    setBusy(true);
    try {
      const updated = await adminApi.reorderProductImages(
        ctx,
        detail.id,
        reordered.map((img) => img.id),
      );
      setDetail((curr) =>
        curr ? { ...curr, images: updated, imageUrl: updated[0]?.imageUrl ?? null } : curr,
      );
      await onReload();
      onNotify('success', 'Gallery order updated.');
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Unable to reorder images.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteImage = async (imageId: string) => {
    if (!detail) return;
    setBusy(true);
    try {
      const updated = await adminApi.deleteProductImage(ctx, detail.id, imageId);
      setDetail((curr) =>
        curr ? { ...curr, images: updated, imageUrl: updated[0]?.imageUrl ?? null } : curr,
      );
      await onReload();
      onNotify('success', 'Image removed.');
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Unable to delete image.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCategory = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminApi.createCategory(ctx, {
        name: catName.trim(),
        slug: (catSlug.trim() || slugify(catName)).toLowerCase(),
        sortOrder: Number.parseInt(catSort, 10) || 0,
      });
      setCatName('');
      setCatSlug('');
      setCatSort('0');
      await onReload();
      onNotify('success', 'Category created.');
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Unable to create category.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCategory = async (cat: Category) => {
    setBusy(true);
    try {
      await adminApi.updateCategory(ctx, cat.id, { isActive: !cat.isActive });
      await onReload();
      onNotify('success', `${cat.name} marked ${cat.isActive ? 'hidden' : 'active'}.`);
    } catch (err) {
      onNotify('error', err instanceof ApiClientError ? err.message : 'Unable to update category.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBranchPrice = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeBranch) return;
    setBusy(true);
    try {
      await adminApi.upsertBranchProduct(ctx, activeBranch.id, {
        productId: priceProdId,
        variantId: priceVarId || null,
        sellingPrice: priceSelling.trim(),
        compareAtPrice: priceCompare.trim() || null,
        isAvailable: priceAvail,
        isSellable: priceSellable,
      });
      await onReload();
      onNotify('success', `Saved price for ${activeBranch.name}.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiClientError ? err.message : 'Unable to save branch pricing.',
      );
    } finally {
      setBusy(false);
    }
  };

  const toggleCategoryId = (list: string[], id: string) =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id];

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Catalog</h1>
          <p className="page-subtitle">
            Manage products, variants, multi-image galleries (up to {MAX_IMAGES}), categories, and
            branch pricing.
          </p>
        </div>
        {canUpdate && (
          <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
            <PlusIcon size={16} />
            New product
          </button>
        )}
      </div>

      <div className="tabs" role="tablist" aria-label="Catalog sections">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'products'}
          className={`tab-btn ${subTab === 'products' ? 'is-active' : ''}`}
          onClick={() => setSubTab('products')}
        >
          Products ({products.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'categories'}
          className={`tab-btn ${subTab === 'categories' ? 'is-active' : ''}`}
          onClick={() => setSubTab('categories')}
        >
          Categories ({categories.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'pricing'}
          className={`tab-btn ${subTab === 'pricing' ? 'is-active' : ''}`}
          onClick={() => setSubTab('pricing')}
        >
          Branch pricing ({branchProducts.length})
        </button>
      </div>

      {subTab === 'products' && (
        <div className="split-grid">
          <section className="panel">
            <div className="panel-header">
              <div className="filter-bar">
                <input
                  type="search"
                  className="search-input"
                  placeholder="Search name, slug, brand, or SKU…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={showInactive}
                    onChange={(e) => setShowInactive(e.target.checked)}
                  />
                  Show hidden
                </label>
              </div>
              <span className="panel-meta tabular">{filteredProducts.length} shown</span>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="empty-state">
                <span>No products match your filter.</span>
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Variants</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProducts.map((product) => (
                      <tr
                        key={product.id}
                        style={{
                          cursor: 'pointer',
                          background:
                            selectedProductId === product.id ? 'var(--primary-soft)' : undefined,
                        }}
                        onClick={() => setSelectedProductId(product.id)}
                      >
                        <td>
                          <div className="product-cell">
                            <div className="row-thumb">
                              {product.imageUrl ? (
                                <img src={product.imageUrl} alt={product.name} />
                              ) : (
                                <ImagePlaceholderIcon size={18} />
                              )}
                            </div>
                            <div>
                              <div className="cell-primary">{product.name}</div>
                              <div className="cell-secondary">
                                {product.brand ? `${product.brand} · ` : ''}
                                {product.slug}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="tabular">{product.variants.length}</td>
                        <td>
                          <ActiveBadge active={product.isActive} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">{detail ? detail.name : 'Product editor'}</h2>
              {detail && (
                <span className="panel-meta tabular">
                  {detail.images.length}/{MAX_IMAGES} images
                </span>
              )}
            </div>
            {!selectedProductId ? (
              <div className="empty-state">
                <span>Select a product to edit details, variants, and its image gallery.</span>
              </div>
            ) : detailLoading || !detail ? (
              <div className="empty-state">
                <span>Loading product…</span>
              </div>
            ) : (
              <div className="panel-body">
                {/* Multi-image gallery manager */}
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      marginBottom: 10,
                    }}
                  >
                    <strong style={{ fontSize: 13 }}>Product gallery</strong>
                    {canUpdate && detail.images.length < MAX_IMAGES && (
                      <label
                        className="btn btn-sm"
                        style={{ cursor: busy ? 'not-allowed' : 'pointer' }}
                      >
                        <UploadIcon size={14} />
                        Upload image
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={busy}
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            void handleImageUpload(f);
                          }}
                        />
                      </label>
                    )}
                  </div>

                  {detail.images.length === 0 ? (
                    <div
                      className="empty-state"
                      style={{
                        border: '1px dashed var(--border-strong)',
                        borderRadius: 'var(--radius-xs)',
                        padding: 20,
                      }}
                    >
                      <ImagePlaceholderIcon size={22} />
                      <span>No images yet. Upload JPEG, PNG, or WEBP (max 5 MB).</span>
                    </div>
                  ) : (
                    <div className="image-grid">
                      {detail.images.map((image, idx) => (
                        <div key={image.id} className="image-tile">
                          <div className="image-tile-media">
                            <img src={image.imageUrl} alt={`${detail.name} ${idx + 1}`} />
                            {idx === 0 && <span className="primary-tag">Primary</span>}
                          </div>
                          {canUpdate && (
                            <div className="image-tile-actions">
                              <div style={{ display: 'flex', gap: 4 }}>
                                <button
                                  type="button"
                                  className="icon-btn"
                                  aria-label="Move image left"
                                  disabled={busy || idx === 0}
                                  onClick={() => void handleMoveImage(idx, -1)}
                                >
                                  <ChevronLeftIcon size={14} />
                                </button>
                                <button
                                  type="button"
                                  className="icon-btn"
                                  aria-label="Move image right"
                                  disabled={busy || idx === detail.images.length - 1}
                                  onClick={() => void handleMoveImage(idx, 1)}
                                >
                                  <ChevronRightIcon size={14} />
                                </button>
                              </div>
                              <button
                                type="button"
                                className="icon-btn"
                                aria-label="Delete image"
                                disabled={busy}
                                onClick={() => void handleDeleteImage(image.id)}
                                style={{ color: 'var(--red-text)' }}
                              >
                                <TrashIcon size={14} />
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Product metadata form */}
                <form
                  onSubmit={(e) => void handleSaveProduct(e)}
                  style={{
                    borderTop: '1px solid var(--border)',
                    paddingTop: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                  }}
                >
                  <div className="form-grid">
                    <div className="field span-2">
                      <label htmlFor="edit-prod-name">Name</label>
                      <input
                        id="edit-prod-name"
                        required
                        disabled={!canUpdate || busy}
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="edit-prod-brand">Brand</label>
                      <input
                        id="edit-prod-brand"
                        disabled={!canUpdate || busy}
                        value={editBrand}
                        onChange={(e) => setEditBrand(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="edit-prod-unit">Base unit</label>
                      <input
                        id="edit-prod-unit"
                        required
                        disabled={!canUpdate || busy}
                        value={editBaseUnit}
                        onChange={(e) => setEditBaseUnit(e.target.value)}
                      />
                    </div>
                    <div className="field span-2">
                      <label htmlFor="edit-prod-desc">Description</label>
                      <textarea
                        id="edit-prod-desc"
                        disabled={!canUpdate || busy}
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                      />
                    </div>
                  </div>

                  {categories.length > 0 && (
                    <div>
                      <span className="field-hint">Categories</span>
                      <div className="chip-row" style={{ marginTop: 6 }}>
                        {categories.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            disabled={!canUpdate || busy}
                            className={`chip ${editCatIds.includes(cat.id) ? 'is-active' : ''}`}
                            onClick={() => setEditCatIds((curr) => toggleCategoryId(curr, cat.id))}
                          >
                            {cat.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      disabled={!canUpdate || busy}
                      checked={editActive}
                      onChange={(e) => setEditActive(e.target.checked)}
                    />
                    Visible in storefront catalog
                  </label>

                  {canUpdate && (
                    <button type="submit" className="btn btn-primary" disabled={busy}>
                      Save product
                    </button>
                  )}
                </form>

                {/* Variants */}
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                  <strong style={{ fontSize: 13 }}>Variants ({detail.variants.length})</strong>
                  {detail.variants.length > 0 && (
                    <ul
                      style={{
                        listStyle: 'none',
                        padding: 0,
                        margin: '8px 0 12px',
                        display: 'grid',
                        gap: 6,
                      }}
                    >
                      {detail.variants.map((v) => (
                        <li
                          key={v.id}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            padding: '8px 10px',
                            background: 'var(--surface-subtle)',
                            borderRadius: 'var(--radius-xs)',
                            fontSize: 13,
                          }}
                        >
                          <span className="cell-primary">{v.variantName}</span>
                          <span className="cell-secondary tabular">
                            {v.sku} · {v.unitValue} {v.unitLabel}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {canUpdate && (
                    <form
                      onSubmit={(e) => void handleCreateVariant(e)}
                      className="form-grid"
                      style={{ marginTop: 8 }}
                    >
                      <div className="field">
                        <label htmlFor="var-sku">SKU</label>
                        <input
                          id="var-sku"
                          required
                          placeholder="GB-ITEM-1KG"
                          value={varSku}
                          onChange={(e) => setVarSku(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="var-name">Variant name</label>
                        <input
                          id="var-name"
                          required
                          placeholder="1 kg pack"
                          value={varName}
                          onChange={(e) => setVarName(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="var-value">Unit value</label>
                        <input
                          id="var-value"
                          required
                          value={varValue}
                          onChange={(e) => setVarValue(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label htmlFor="var-label">Unit label</label>
                        <input
                          id="var-label"
                          required
                          value={varLabel}
                          onChange={(e) => setVarLabel(e.target.value)}
                        />
                      </div>
                      <div className="span-2">
                        <button type="submit" className="btn btn-sm" disabled={busy}>
                          <PlusIcon size={14} />
                          Add variant
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'categories' && (
        <div className="split-grid">
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">All categories</h2>
            </div>
            {categories.length === 0 ? (
              <div className="empty-state">No categories yet.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Slug</th>
                      <th>Order</th>
                      <th>Status</th>
                      {canUpdate && <th>Action</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {categories.map((cat) => (
                      <tr key={cat.id}>
                        <td className="cell-primary">{cat.name}</td>
                        <td className="cell-secondary">{cat.slug}</td>
                        <td className="tabular">{cat.sortOrder}</td>
                        <td>
                          <ActiveBadge active={cat.isActive} />
                        </td>
                        {canUpdate && (
                          <td>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={busy}
                              onClick={() => void handleToggleCategory(cat)}
                            >
                              {cat.isActive ? 'Hide' : 'Show'}
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {canUpdate && (
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Create category</h2>
              </div>
              <form className="panel-body" onSubmit={(e) => void handleCreateCategory(e)}>
                <div className="field">
                  <label htmlFor="cat-name">Category name</label>
                  <input
                    id="cat-name"
                    required
                    value={catName}
                    onChange={(e) => {
                      setCatName(e.target.value);
                      if (!catSlug) setCatSlug(slugify(e.target.value));
                    }}
                    placeholder="Bakery"
                  />
                </div>
                <div className="field">
                  <label htmlFor="cat-slug">Slug</label>
                  <input
                    id="cat-slug"
                    required
                    value={catSlug}
                    onChange={(e) => setCatSlug(e.target.value)}
                    placeholder="bakery"
                  />
                </div>
                <div className="field">
                  <label htmlFor="cat-sort">Sort order</label>
                  <input
                    id="cat-sort"
                    type="number"
                    min="0"
                    value={catSort}
                    onChange={(e) => setCatSort(e.target.value)}
                  />
                </div>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  Create category
                </button>
              </form>
            </section>
          )}
        </div>
      )}

      {subTab === 'pricing' && (
        <div className="split-grid">
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title">
                {activeBranch ? `${activeBranch.name} prices` : 'Branch prices'}
              </h2>
            </div>
            {!activeBranch ? (
              <div className="empty-state">Select a branch first.</div>
            ) : branchProducts.length === 0 ? (
              <div className="empty-state">No products assigned to this branch yet.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Selling</th>
                      <th>Compare at</th>
                      <th>Availability</th>
                    </tr>
                  </thead>
                  <tbody>
                    {branchProducts.map((bp) => (
                      <tr
                        key={bp.id}
                        style={{ cursor: 'pointer' }}
                        onClick={() => {
                          setPriceProdId(bp.productId);
                          setPriceVarId(bp.variantId ?? '');
                          setPriceSelling(bp.sellingPrice);
                          setPriceCompare(bp.compareAtPrice ?? '');
                          setPriceAvail(bp.isAvailable);
                          setPriceSellable(bp.isSellable);
                        }}
                      >
                        <td>
                          <div className="cell-primary">{bp.productName}</div>
                          <div className="cell-secondary tabular">
                            {bp.variantName ?? 'Base product'}
                            {bp.sku ? ` · ${bp.sku}` : ''}
                          </div>
                        </td>
                        <td className="tabular cell-primary">
                          {formatMoneyDecimal(bp.sellingPrice)}
                        </td>
                        <td className="tabular cell-secondary">
                          {bp.compareAtPrice ? formatMoneyDecimal(bp.compareAtPrice) : '—'}
                        </td>
                        <td>
                          <ActiveBadge
                            active={bp.isAvailable && bp.isSellable}
                            trueLabel="Sellable"
                            falseLabel="Unavailable"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {canUpdate && activeBranch && (
            <section className="panel">
              <div className="panel-header">
                <h2 className="panel-title">Set branch price</h2>
              </div>
              <form className="panel-body" onSubmit={(e) => void handleSaveBranchPrice(e)}>
                <div className="field">
                  <label htmlFor="bp-prod">Product</label>
                  <select
                    id="bp-prod"
                    required
                    value={priceProdId}
                    onChange={(e) => {
                      setPriceProdId(e.target.value);
                      setPriceVarId('');
                    }}
                  >
                    <option value="">Select product…</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedPriceProduct && selectedPriceProduct.variants.length > 0 && (
                  <div className="field">
                    <label htmlFor="bp-var">Variant</label>
                    <select
                      id="bp-var"
                      value={priceVarId}
                      onChange={(e) => setPriceVarId(e.target.value)}
                    >
                      <option value="">Base product (no variant)</option>
                      {selectedPriceProduct.variants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.variantName} ({v.sku})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="form-grid">
                  <div className="field">
                    <label htmlFor="bp-selling">Selling price (BDT)</label>
                    <input
                      id="bp-selling"
                      required
                      placeholder="320.00"
                      value={priceSelling}
                      onChange={(e) => setPriceSelling(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="bp-compare">Compare-at price</label>
                    <input
                      id="bp-compare"
                      placeholder="Optional"
                      value={priceCompare}
                      onChange={(e) => setPriceCompare(e.target.value)}
                    />
                  </div>
                </div>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={priceAvail}
                    onChange={(e) => setPriceAvail(e.target.checked)}
                  />
                  Available at {activeBranch.code}
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={priceSellable}
                    onChange={(e) => setPriceSellable(e.target.checked)}
                  />
                  Sellable online
                </label>

                <button type="submit" className="btn btn-primary" disabled={busy || !priceProdId}>
                  Save branch price
                </button>
              </form>
            </section>
          )}
        </div>
      )}

      {createOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="New product">
          <form className="modal-card panel-body" onSubmit={(e) => void handleCreateProduct(e)}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="page-title" style={{ fontSize: 22 }}>
                New product
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setCreateOpen(false)}
              >
                Close
              </button>
            </div>
            <div className="form-grid">
              <div className="field span-2">
                <label htmlFor="new-prod-name">Product name</label>
                <input
                  id="new-prod-name"
                  required
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    if (!newSlugTouched) setNewSlug(slugify(e.target.value));
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="new-prod-slug">Slug</label>
                <input
                  id="new-prod-slug"
                  required
                  value={newSlug}
                  onChange={(e) => {
                    setNewSlugTouched(true);
                    setNewSlug(e.target.value);
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="new-prod-brand">Brand</label>
                <input
                  id="new-prod-brand"
                  value={newBrand}
                  onChange={(e) => setNewBrand(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="new-prod-unit">Base unit</label>
                <input
                  id="new-prod-unit"
                  required
                  value={newBaseUnit}
                  onChange={(e) => setNewBaseUnit(e.target.value)}
                />
              </div>
              <div className="field span-2">
                <label htmlFor="new-prod-desc">Description</label>
                <textarea
                  id="new-prod-desc"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                />
              </div>
            </div>
            {categories.length > 0 && (
              <div>
                <span className="field-hint">Categories</span>
                <div className="chip-row" style={{ marginTop: 6 }}>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`chip ${newCatIds.includes(cat.id) ? 'is-active' : ''}`}
                      onClick={() => setNewCatIds((curr) => toggleCategoryId(curr, cat.id))}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="action-row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setCreateOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                Create product
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
