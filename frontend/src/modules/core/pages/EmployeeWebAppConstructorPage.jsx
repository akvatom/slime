import React, { useEffect, useMemo, useState } from "react";
import {
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Eye,
  Hash,
  Home,
  LayoutGrid,
  Lock,
  Menu,
  Pencil,
  PieChart,
  Plus,
  QrCode,
  Save,
  Settings,
  Sparkles,
  Smartphone,
  Trash2,
  Wand2,
} from "lucide-react";

import Page from "../../../shared/ui/Page";
import Card from "../../../shared/ui/Card";
import Button from "../../../shared/ui/Button";
import { FloatingAlerts } from "../../../shared/ui/Toast";
import Field from "../../../shared/ui/Field";
import Select from "../../../shared/ui/Select";
import Switch from "../../../shared/ui/Switch";
import TextInput from "../../../shared/ui/TextInput";
import SearchField from "../../../shared/ui/SearchField";
import LoadingLogo from "../../../shared/ui/LoadingLogo";
import Modal from "../../../shared/ui/Modal";
import "../styles/employee-webapp.css";

import {
  createEmployeeWebAppCustomSectionRequest,
  deleteEmployeeWebAppCustomSectionRequest,
  getEmployeeWebAppLayoutRequest,
  getEmployeeWebAppLayoutsRequest,
  getEmployeeWebAppRegistryRequest,
  getRolesRequest,
  saveEmployeeWebAppLayoutRequest,
  updateEmployeeWebAppCustomSectionRequest,
} from "../api";
import EmptyState from "../../../shared/ui/EmptyState";

const CORE_KEYS = [
  "core.home",
  "core.sessions",
  "core.notifications",
  "core.settings",
];
const CORE_EDITABLE_KEYS = ["core.home"];
const QR_CARD_KEY = "core.home.qr_auth";

const ICON_OPTIONS = [
  { value: "home", label: "Дом / главный экран" },
  { value: "qr", label: "QR авторизация" },
  { value: "pie", label: "Пирог / аналитика" },
  { value: "chart", label: "График / метрика" },
  { value: "bell", label: "Уведомления" },
  { value: "clock", label: "Время / сессии" },
  { value: "settings", label: "Настройки" },
  { value: "menu", label: "Меню" },
  { value: "smartphone", label: "WebApp / мобильный" },
];

const iconMap = {
  home: Home,
  clock: Clock3,
  bell: Bell,
  settings: Settings,
  qr: QrCode,
  chart: PieChart,
  pie: PieChart,
  menu: Menu,
  smartphone: Smartphone,
};

function normalizeCustomKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ".")
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/\.{2,}/g, ".")
    .replace(/^\.+|\.+$/g, "");
}

function renderIconSelectValue(option) {
  const Icon = iconMap[option.value] || Smartphone;

  return (
    <span className="ewc-icon-select-row ewc-icon-select-row-value">
      <span className="ewc-icon-select-mark">
        <Icon size={16} />
      </span>
      <span className="ewc-icon-select-copy">
        <b>{option.label}</b>
      </span>
    </span>
  );
}

function renderIconSelectOption(option, active) {
  const Icon = iconMap[option.value] || Smartphone;

  return (
    <span className="ewc-icon-select-row">
      <span className="ewc-icon-select-mark">
        <Icon size={16} />
      </span>
      <span className="ewc-icon-select-copy">
        <b>{option.label}</b>
        <small>{option.value}</small>
      </span>
      {active && <CheckCircle2 size={16} className="ewc-icon-select-check" />}
    </span>
  );
}

function sectionIcon(item, size = 18) {
  const Icon = iconMap[item?.icon] || Smartphone;
  return <Icon size={size} />;
}

function safeTitle(item, key) {
  return item?.title || item?.name || key;
}

function getFallbackQrCard() {
  return {
    key: QR_CARD_KEY,
    enabled: true,
    order: 0,
    required: true,
    content_json: {},
  };
}

function normalizeCards(sectionKey, cards = []) {
  const source = Array.isArray(cards) ? cards : [];
  const seen = new Set();
  const result = [];

  source.forEach((item, index) => {
    const key = String(item?.key || "")
      .trim()
      .toLowerCase();
    if (!key || seen.has(key)) return;

    seen.add(key);
    const isQr = sectionKey === "core.home" && key === QR_CARD_KEY;

    result.push({
      key,
      enabled: isQr ? true : item.enabled !== false,
      order: Number.isFinite(item.order) ? item.order : index,
      required: isQr || item.required === true,
      content_json:
        item.content_json && typeof item.content_json === "object"
          ? item.content_json
          : {},
    });
  });

  if (sectionKey === "core.home" && !seen.has(QR_CARD_KEY)) {
    result.unshift(getFallbackQrCard());
  }

  return result
    .sort((a, b) => a.order - b.order)
    .map((item, index) => ({ ...item, order: index }));
}

function normalizeSections(layoutJson) {
  return [...(layoutJson?.sections || [])]
    .map((item, index) => {
      const key = String(item.key || "")
        .trim()
        .toLowerCase();

      return {
        key,
        enabled: CORE_KEYS.includes(key) ? true : item.enabled !== false,
        order: Number.isFinite(item.order) ? item.order : index,
        required: CORE_KEYS.includes(key) || item.required === true,
        cards: normalizeCards(key, item.cards),
      };
    })
    .filter((item) => item.key)
    .sort((a, b) => a.order - b.order)
    .map((item, index) => ({ ...item, order: index }));
}

function canEditSectionCards(sectionKey) {
  if (CORE_KEYS.includes(sectionKey)) {
    return CORE_EDITABLE_KEYS.includes(sectionKey);
  }

  return true;
}

function cardFitsSection(card, sectionKey) {
  const targets = card?.target_sections || [];
  return (
    !targets.length || targets.includes("*") || targets.includes(sectionKey)
  );
}

function SectionBadge({ section }) {
  const label =
    section?.source === "custom"
      ? "custom"
      : section?.source === "core"
        ? "core"
        : section?.module || "module";

  return (
    <span className={`ewc-badge ewc-badge-${section?.source || "module"}`}>
      {label}
    </span>
  );
}

function CardBadge({ card }) {
  const label =
    card?.source === "core" ? "core" : card?.module || card?.source || "card";
  return (
    <span className={`ewc-badge ewc-badge-${card?.source || "module"}`}>
      {label}
    </span>
  );
}

function PhonePreview({ sections }) {
  const visibleSections = sections.filter((item) => item.enabled);
  const first = visibleSections[0];
  const cards = normalizeCards(first?.key, first?.cards || []);
  const visibleCards = cards.filter((card) => card.enabled !== false);

  return (
    <div className="ewc-phone ewc-phone-telegram_auto">
      <div className="ewc-phone-status">
        Employee WebApp
        <span>Тема Telegram</span>
      </div>
      <div className="ewc-phone-body ewc-phone-body-scroll">
        {first ? (
          <>
            <div className="ewc-preview-header">
              <div className="ewc-preview-icon">{sectionIcon(first, 22)}</div>
              <div>
                <b>{safeTitle(first, first.key)}</b>
                <p>{first.description || "Раздел WebApp сотрудника"}</p>
              </div>
            </div>

            {visibleCards.length ? (
              visibleCards.map((card) => (
                <div key={card.key} className="ewc-preview-card">
                  <div className="ewc-preview-header">
                    <div className="ewc-preview-icon">
                      {sectionIcon(card, 18)}
                    </div>
                    <div>
                      <b>{safeTitle(card, card.key)}</b>
                      <p>{card.description || card.key}</p>
                    </div>
                  </div>
                  {(card.component_type || "").includes("qr_auth") && (
                    <button className="ewc-qr-button" type="button">
                      <QrCode size={20} />
                      Запустить авторизацию по QR
                    </button>
                  )}
                  {((card.component_type || "").includes("analytics") ||
                    card.icon === "pie") && (
                    <div className="ewc-pie-demo">
                      <PieChart size={42} />
                      <span>Аналитика</span>
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div className="ewc-preview-json">
                {first.source === "custom"
                  ? JSON.stringify(
                      first.content_json || first.preview_data || {},
                      null,
                      2,
                    )
                  : "Карточки раздела пока не настроены"}
              </div>
            )}
          </>
        ) : (
          <EmptyState>Нет включённых разделов</EmptyState>
        )}
      </div>
      <div className="ewc-burger-preview">
        <Menu size={22} />
        <div className="ewc-quick-circles">
          {visibleSections
            .slice(0, 6)
            .map((section) => (
              <span key={section.key}>{sectionIcon(section, 15)}</span>
            ))}
        </div>
      </div>
    </div>
  );
}

export default function EmployeeWebAppConstructorPage() {
  const [registry, setRegistry] = useState({
    sections: [],
    cards: [],
    custom_sections: [],
    core_section_keys: CORE_KEYS,
    core_editable_section_keys: CORE_EDITABLE_KEYS,
    protected_card_keys: [QR_CARD_KEY],
    security: {},
  });
  const [roles, setRoles] = useState([]);
  const [layouts, setLayouts] = useState([]);
  const [selectedRoleId, setSelectedRoleId] = useState(null);
  const [selectedSectionKey, setSelectedSectionKey] = useState("core.home");
  const [layoutSections, setLayoutSections] = useState([]);
  const [customForm, setCustomForm] = useState({
    key: "custom.analytics",
    title: "Аналитика",
    description: "Раздел с карточками аналитики для сотрудника",
    icon: "pie",
  });
  const [editingCustomId, setEditingCustomId] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [sectionSearch, setSectionSearch] = useState("");
  const [activeBuilderTab, setActiveBuilderTab] = useState("menu");
  const [customModalOpen, setCustomModalOpen] = useState(false);

  const allSections = useMemo(() => {
    const custom = (registry.custom_sections || []).map((item) => ({
      ...item,
      source: "custom",
      readonly: false,
      required: false,
      default_enabled: false,
      preview_data: item.content_json || {},
    }));

    return [...(registry.sections || []), ...custom];
  }, [registry]);

  const allCards = useMemo(() => registry.cards || [], [registry]);

  const sectionsByKey = useMemo(() => {
    return Object.fromEntries(allSections.map((item) => [item.key, item]));
  }, [allSections]);

  const cardsByKey = useMemo(() => {
    return Object.fromEntries(allCards.map((item) => [item.key, item]));
  }, [allCards]);

  const previewSections = useMemo(() => {
    return layoutSections
      .map((item) => ({
        ...(sectionsByKey[item.key] || { key: item.key, title: item.key }),
        ...item,
        cards: normalizeCards(item.key, item.cards).map((card) => ({
          ...(cardsByKey[card.key] || { key: card.key, title: card.key }),
          ...card,
        })),
      }))
      .filter((item) => sectionsByKey[item.key]);
  }, [layoutSections, sectionsByKey, cardsByKey]);

  const selectedRole = roles.find((role) => role.id === Number(selectedRoleId));
  const currentLayoutSummary = layouts.find(
    (layout) => layout.role_id === Number(selectedRoleId),
  );
  const selectedLayoutSection =
    layoutSections.find((item) => item.key === selectedSectionKey) ||
    layoutSections[0];
  const selectedSection = selectedLayoutSection
    ? sectionsByKey[selectedLayoutSection.key]
    : null;
  const selectedCards = selectedLayoutSection
    ? normalizeCards(
        selectedLayoutSection.key,
        selectedLayoutSection.cards,
      ).map((card) => ({
        ...(cardsByKey[card.key] || { key: card.key, title: card.key }),
        ...card,
      }))
    : [];
  const selectedSectionEditable = selectedLayoutSection
    ? canEditSectionCards(selectedLayoutSection.key)
    : false;
  const availableCards = selectedLayoutSection
    ? allCards.filter((card) =>
        cardFitsSection(card, selectedLayoutSection.key),
      )
    : [];

  const filteredCatalogSections = useMemo(() => {
    const query = sectionSearch.trim().toLowerCase();

    if (!query) return allSections;

    return allSections.filter((section) => {
      const haystack = [
        section.key,
        section.title,
        section.name,
        section.description,
        section.module,
        section.source,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(query);
    });
  }, [allSections, sectionSearch]);

  const enabledSectionsCount = layoutSections.filter((item) => item.enabled).length;
  const cardsCount = layoutSections.reduce(
    (total, section) => total + normalizeCards(section.key, section.cards).length,
    0,
  );
  const customFormKey = normalizeCustomKey(customForm.key);
  const customFormTitle = String(customForm.title || "").trim();
  const customFormError = useMemo(() => {
    if (!customFormKey) return "Укажи key custom-раздела";
    if (!/^[a-z0-9]+[a-z0-9._-]*$/.test(customFormKey)) {
      return "Key может содержать только lowercase, цифры, точку, дефис и подчёркивание";
    }
    if (!customFormTitle) return "Укажи название custom-раздела";

    const duplicate = (registry.custom_sections || []).some(
      (section) => section.key === customFormKey && section.id !== editingCustomId,
    );

    return duplicate ? "Раздел с таким key уже есть" : "";
  }, [customFormKey, customFormTitle, registry.custom_sections, editingCustomId]);

  useEffect(() => {
    loadInitialData();
  }, []);

  useEffect(() => {
    if (selectedRoleId) {
      loadRoleLayout(selectedRoleId);
    }
  }, [selectedRoleId]);

  async function loadInitialData() {
    setIsLoading(true);
    setError("");

    try {
      const [registryData, roleData, layoutData] = await Promise.all([
        getEmployeeWebAppRegistryRequest(),
        getRolesRequest({ force: true }),
        getEmployeeWebAppLayoutsRequest(),
      ]);

      setRegistry({
        ...registryData,
        core_editable_section_keys: registryData.core_editable_section_keys
          ?.length
          ? registryData.core_editable_section_keys
          : CORE_EDITABLE_KEYS,
        protected_card_keys: registryData.protected_card_keys?.length
          ? registryData.protected_card_keys
          : [QR_CARD_KEY],
      });
      setRoles(roleData);
      setLayouts(layoutData);

      const firstRole = roleData[0];
      if (firstRole) {
        setSelectedRoleId(firstRole.id);
      }
    } catch (err) {
      setError(err.message || "Ошибка загрузки Employee WebApp constructor");
    } finally {
      setIsLoading(false);
    }
  }

  async function loadRoleLayout(roleId) {
    setError("");

    try {
      const data = await getEmployeeWebAppLayoutRequest(roleId);
      const normalized = normalizeSections(data.layout_json);
      setLayoutSections(normalized);
      setSelectedSectionKey(
        normalized.some((item) => item.key === selectedSectionKey)
          ? selectedSectionKey
          : normalized[0]?.key || "core.home",
      );
    } catch (err) {
      setError(err.message || "Ошибка загрузки layout роли");
    }
  }

  function addSection(section) {
    if (!section?.key) return;

    setLayoutSections((prev) => {
      if (prev.some((item) => item.key === section.key)) return prev;

      return [
        ...prev,
        {
          key: section.key,
          enabled:
            section.source === "core" ? true : section.default_enabled === true,
          order: prev.length,
          required: section.source === "core" || section.required === true,
          cards: normalizeCards(section.key, []),
        },
      ];
    });
    setSelectedSectionKey(section.key);
  }

  function toggleSection(key) {
    setLayoutSections((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        if (CORE_KEYS.includes(key) || item.required)
          return { ...item, enabled: true };
        return { ...item, enabled: !item.enabled };
      }),
    );
  }

  function removeSection(key) {
    if (CORE_KEYS.includes(key)) return;

    setLayoutSections((prev) => {
      const next = prev
        .filter((item) => item.key !== key)
        .map((item, index) => ({ ...item, order: index }));

      if (selectedSectionKey === key) {
        setSelectedSectionKey(next[0]?.key || "core.home");
      }

      return next;
    });
  }

  function moveSection(key, direction) {
    setLayoutSections((prev) => {
      const list = [...prev];
      const index = list.findIndex((item) => item.key === key);
      const nextIndex = index + direction;

      if (index < 0 || nextIndex < 0 || nextIndex >= list.length) {
        return prev;
      }

      [list[index], list[nextIndex]] = [list[nextIndex], list[index]];

      return list.map((item, idx) => ({ ...item, order: idx }));
    });
  }

  function updateCards(sectionKey, updater) {
    if (!canEditSectionCards(sectionKey)) return;

    setLayoutSections((prev) =>
      prev.map((section) => {
        if (section.key !== sectionKey) return section;
        const nextCards = updater(normalizeCards(section.key, section.cards));
        return {
          ...section,
          cards: normalizeCards(section.key, nextCards),
        };
      }),
    );
  }

  function addCard(card) {
    if (!selectedLayoutSection || !card?.key) return;

    updateCards(selectedLayoutSection.key, (cards) => {
      if (cards.some((item) => item.key === card.key)) return cards;
      return [
        ...cards,
        {
          key: card.key,
          enabled: true,
          order: cards.length,
          required: card.required === true,
          content_json: {},
        },
      ];
    });
  }

  function toggleCard(cardKey) {
    if (!selectedLayoutSection || cardKey === QR_CARD_KEY) return;

    updateCards(selectedLayoutSection.key, (cards) =>
      cards.map((card) => {
        if (card.key !== cardKey) return card;
        if (card.required) return { ...card, enabled: true };
        return { ...card, enabled: !card.enabled };
      }),
    );
  }

  function removeCard(cardKey) {
    if (!selectedLayoutSection || cardKey === QR_CARD_KEY) return;

    updateCards(selectedLayoutSection.key, (cards) =>
      cards
        .filter((card) => card.key !== cardKey)
        .map((card, index) => ({ ...card, order: index })),
    );
  }

  function moveCard(cardKey, direction) {
    if (!selectedLayoutSection) return;

    updateCards(selectedLayoutSection.key, (cards) => {
      const list = [...cards];
      const index = list.findIndex((item) => item.key === cardKey);
      const nextIndex = index + direction;

      if (index < 0 || nextIndex < 0 || nextIndex >= list.length) {
        return cards;
      }

      [list[index], list[nextIndex]] = [list[nextIndex], list[index]];
      return list.map((item, idx) => ({ ...item, order: idx }));
    });
  }

  function updateCustomFormField(field, value) {
    setCustomForm((prev) => ({ ...prev, [field]: value }));
  }

  async function saveLayout() {
    if (!selectedRoleId) return;

    setError("");
    setSuccess("");

    try {
      const layoutJson = {
        version: 1,
        sections: normalizeSections({ sections: layoutSections }),
      };

      await saveEmployeeWebAppLayoutRequest(selectedRoleId, layoutJson);
      const layoutData = await getEmployeeWebAppLayoutsRequest();
      setLayouts(layoutData);
      setSuccess("Layout роли сохранён");
    } catch (err) {
      setError(err.message || "Ошибка сохранения layout");
    }
  }

  async function saveCustomSection() {
    if (customFormError) {
      setError(customFormError);
      return;
    }

    setError("");
    setSuccess("");

    try {
      const payload = {
        key: customFormKey,
        title: customFormTitle,
        description: customForm.description,
        icon: customForm.icon,
        component_type: "custom.section",
        content_json: {},
        is_active: true,
      };

      if (editingCustomId) {
        await updateEmployeeWebAppCustomSectionRequest(
          editingCustomId,
          payload,
        );
        setSuccess("Custom-раздел обновлён");
      } else {
        await createEmployeeWebAppCustomSectionRequest(payload);
        setSuccess("Custom-раздел создан");
      }

      const registryData = await getEmployeeWebAppRegistryRequest();
      setRegistry((prev) => ({ ...prev, ...registryData }));
      setCustomModalOpen(false);
      resetCustomForm();
    } catch (err) {
      setError(err.message || "Ошибка сохранения custom-раздела");
    }
  }

  function editCustomSection(section) {
    setEditingCustomId(section.id);
    setCustomForm({
      key: section.key,
      title: section.title,
      description: section.description || "",
      icon: section.icon || "pie",
    });
    setCustomModalOpen(true);
  }

  function openCreateCustomSectionModal() {
    resetCustomForm();
    setCustomModalOpen(true);
  }

  function closeCustomSectionModal() {
    setCustomModalOpen(false);
  }

  async function deleteCustomSection(section) {
    setError("");
    setSuccess("");

    try {
      await deleteEmployeeWebAppCustomSectionRequest(section.id);
      const registryData = await getEmployeeWebAppRegistryRequest();
      setRegistry((prev) => ({ ...prev, ...registryData }));
      setLayoutSections((prev) =>
        prev.filter((item) => item.key !== section.key),
      );
      if (selectedSectionKey === section.key) {
        setSelectedSectionKey("core.home");
      }
      setSuccess("Custom-раздел удалён");
    } catch (err) {
      setError(err.message || "Ошибка удаления custom-раздела");
    }
  }

  function resetCustomForm() {
    setEditingCustomId(null);
    setCustomForm({
      key: "custom.analytics",
      title: "Аналитика",
      description: "Раздел с карточками аналитики для сотрудника",
      icon: "pie",
    });
  }

  return (
    <Page
      title="Employee WebApp Constructor"
      subtitle="Сборка мобильного WebApp для сотрудников: роли, разделы и карточки."
      actions={
        <Button onClick={saveLayout} disabled={!selectedRoleId}>
          <Save size={16} />
          Сохранить layout
        </Button>
      }
    >
      <FloatingAlerts error={error} success={success} onDismissError={() => setError("")} onDismissSuccess={() => setSuccess("")} />

      {!isLoading && (
        <div className="ewc-builder-hero">
          <div className="ewc-builder-hero-main">
            <div className="ewc-builder-hero-icon">
              <LayoutGrid size={22} />
            </div>
            <div>
              <b>Layout сотрудника</b>
              <span>
                {selectedRole?.name
                  ? `Сейчас настраивается роль ${selectedRole.name}`
                  : "Выбери роль, чтобы собрать мобильный WebApp"}
              </span>
            </div>
          </div>
          <div className="ewc-stat-pills">
            <span><Sparkles size={14} /> {enabledSectionsCount}/{layoutSections.length} разделов включено</span>
            <span><PieChart size={14} /> {cardsCount} карточек</span>
          </div>
        </div>
      )}

      {!isLoading && (
        <div className="ewc-builder-tabs" role="tablist" aria-label="Employee WebApp builder tabs">
          <button
            type="button"
            role="tab"
            aria-selected={activeBuilderTab === "menu"}
            className={activeBuilderTab === "menu" ? "active" : ""}
            onClick={() => setActiveBuilderTab("menu")}
          >
            Настройка меню для ролей
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeBuilderTab === "sections"}
            className={activeBuilderTab === "sections" ? "active" : ""}
            onClick={() => setActiveBuilderTab("sections")}
          >
            Редактирование разделов
          </button>
        </div>
      )}

      {isLoading ? (
        <Card>
          <LoadingLogo inline label="Загрузка конструктора" />
        </Card>
      ) : activeBuilderTab === "menu" ? (
        <div className="ewc-grid">
          <Card title="Роли" className="ewc-top-card ewc-roles-card">
            <div className="ewc-role-list">
              {roles.map((role) => (
                <button
                  key={role.id}
                  className={`ewc-role-item ${Number(selectedRoleId) === role.id ? "active" : ""}`}
                  type="button"
                  onClick={() => setSelectedRoleId(role.id)}
                >
                  <b>{role.name}</b>
                  <span>
                    {layouts.find((layout) => layout.role_id === role.id)?.id
                      ? "layout настроен"
                      : "default layout"}
                  </span>
                </button>
              ))}
            </div>

            <div className="ewc-security-note">
              <Lock size={16} />
              WebApp-сессии отделены от обычного входа на сайт и не должны иметь
              доступ к админским API.
            </div>
          </Card>

          <Card
            title={`Разделы роли${selectedRole ? `: ${selectedRole.name}` : ""}`}
            className="ewc-top-card ewc-sections-card"
          >
            <div className="ewc-layout-list">
              {layoutSections.map((item) => {
                const section = sectionsByKey[item.key];

                if (!section) return null;

                const isCore = CORE_KEYS.includes(item.key) || section.source === "core";
                const isLocked = isCore || section.readonly;
                const isActive = selectedSectionKey === item.key;

                return (
                  <div
                    key={item.key}
                    className={`ewc-layout-item ${isActive ? "active" : ""}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedSectionKey(item.key)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") setSelectedSectionKey(item.key);
                    }}
                  >
                    <div className="ewc-layout-main">
                      <div className="ewc-layout-icon">
                        {sectionIcon(section)}
                      </div>
                      <div>
                        <div className="ewc-layout-title">
                          <b>{safeTitle(section, item.key)}</b>
                          <SectionBadge section={section} />
                          {isCore && (
                            <span className="ewc-lock">
                              <Lock size={13} /> core
                            </span>
                          )}
                          {!isCore && section.readonly && (
                            <span className="ewc-lock">
                              <Eye size={13} /> readonly meta
                            </span>
                          )}
                        </div>
                        <p>{section.description || item.key}</p>
                        <code>{item.key}</code>
                        <span className="ewc-card-count">
                          {normalizeCards(item.key, item.cards).length} карточек
                        </span>
                      </div>
                    </div>

                    <div
                      className="ewc-layout-actions"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <Switch
                        checked={item.enabled}
                        disabled={isCore}
                        onChange={() => toggleSection(item.key)}
                        label="Вкл."
                      />
                      <button type="button" onClick={() => moveSection(item.key, -1)}>
                        <ChevronUp size={16} />
                      </button>
                      <button type="button" onClick={() => moveSection(item.key, 1)}>
                        <ChevronDown size={16} />
                      </button>
                      {!isCore && (
                        <button type="button" onClick={() => removeSection(item.key)}>
                          <Trash2 size={16} />
                        </button>
                      )}
                      {isLocked && <Lock size={16} className="ewc-muted-icon" />}
                    </div>
                  </div>
                );
              })}
            </div>

            {!layoutSections.length && (
              <EmptyState>
                Выбери роль, чтобы настроить список разделов
              </EmptyState>
            )}
          </Card>

          <Card title="Каталог разделов" className="ewc-top-card ewc-catalog-card">
            <SearchField
              className="ewc-search-field"
              value={sectionSearch}
              onChange={(event) => setSectionSearch(event.target.value)}
              placeholder="Найти раздел по названию, key или module"
            />
            <div className="ewc-catalog-list ewc-catalog-list-scroll">
              {filteredCatalogSections.map((section) => {
                const exists = layoutSections.some((item) => item.key === section.key);

                return (
                  <div key={section.key} className="ewc-catalog-item">
                    <div>
                      <div className="ewc-catalog-title">
                        {sectionIcon(section)}
                        <b>{safeTitle(section, section.key)}</b>
                        <SectionBadge section={section} />
                      </div>
                      <p>{section.description || section.key}</p>
                      <code>{section.key}</code>
                    </div>
                    <Button variant="secondary" disabled={exists} onClick={() => addSection(section)}>
                      <Plus size={15} />
                      {exists ? "Добавлен" : "Добавить"}
                    </Button>
                  </div>
                );
              })}
            </div>
            {!filteredCatalogSections.length && (
              <EmptyState>Ничего не найдено</EmptyState>
            )}
          </Card>
        </div>
      ) : (
        <div className="ewc-section-editor-grid">
          <Card
            title="Раздел для редактирования"
            className="ewc-section-picker-card"
            actions={
              <Button variant="secondary" onClick={openCreateCustomSectionModal}>
                <Plus size={15} />
                Custom-раздел
              </Button>
            }
          >
            <div className="ewc-layout-list ewc-section-picker-list">
              {layoutSections.map((item) => {
                const section = sectionsByKey[item.key];
                if (!section) return null;

                const isCore = CORE_KEYS.includes(item.key) || section.source === "core";
                const isCustom = section.source === "custom";
                const isActive = selectedSectionKey === item.key;

                return (
                  <div
                    key={item.key}
                    className={`ewc-layout-item ewc-section-picker-item ${isActive ? "active" : ""}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedSectionKey(item.key)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") setSelectedSectionKey(item.key);
                    }}
                  >
                    <div className="ewc-layout-main">
                      <div className="ewc-layout-icon">{sectionIcon(section)}</div>
                      <div>
                        <div className="ewc-layout-title">
                          <b>{safeTitle(section, item.key)}</b>
                          <SectionBadge section={section} />
                          {isCore && <span className="ewc-lock"><Lock size={13} /> core</span>}
                        </div>
                        <p>{section.description || item.key}</p>
                        <code>{item.key}</code>
                      </div>
                    </div>
                    {isCustom && (
                      <div className="ewc-layout-actions" onClick={(event) => event.stopPropagation()}>
                        <Button variant="secondary" onClick={() => editCustomSection(section)}>
                          <Pencil size={15} />
                          Редактировать
                        </Button>
                        <Button variant="danger" onClick={() => deleteCustomSection(section)}>
                          <Trash2 size={15} />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {!layoutSections.length && (
              <EmptyState>В этой роли пока нет разделов</EmptyState>
            )}
          </Card>

          <Card
            title={`Карточки раздела${selectedSection ? `: ${safeTitle(selectedSection, selectedLayoutSection?.key)}` : ""}`}
            className="ewc-cards-card ewc-card-editor-card"
          >
            {!selectedLayoutSection ? (
              <EmptyState>Выбери раздел для настройки карточек</EmptyState>
            ) : !selectedSectionEditable ? (
              <div className="ewc-security-note">
                <Lock size={16} />
                Этот core-раздел нельзя редактировать. Настраивать карточки
                можно в главном экране и не-core разделах.
              </div>
            ) : (
              <div className="ewc-card-editor-list">
                {selectedCards.map((card) => {
                  const isProtected = card.key === QR_CARD_KEY || card.required;

                  return (
                    <div key={card.key} className="ewc-card-editor-item">
                      <div className="ewc-layout-main">
                        <div className="ewc-layout-icon">{sectionIcon(card)}</div>
                        <div>
                          <div className="ewc-layout-title">
                            <b>{safeTitle(card, card.key)}</b>
                            <CardBadge card={card} />
                            {isProtected && (
                              <span className="ewc-lock">
                                <Lock size={13} /> обязательно
                              </span>
                            )}
                          </div>
                          <p>{card.description || card.key}</p>
                          <code>{card.key}</code>
                        </div>
                      </div>
                      <div className="ewc-layout-actions">
                        <Switch
                          checked={card.enabled !== false}
                          disabled={isProtected}
                          onChange={() => toggleCard(card.key)}
                          label="Вкл."
                        />
                        <button type="button" onClick={() => moveCard(card.key, -1)}>
                          <ChevronUp size={16} />
                        </button>
                        <button type="button" onClick={() => moveCard(card.key, 1)}>
                          <ChevronDown size={16} />
                        </button>
                        {!isProtected && (
                          <button type="button" onClick={() => removeCard(card.key)}>
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {!selectedCards.length && (
                  <EmptyState>Карточек пока нет</EmptyState>
                )}
              </div>
            )}
          </Card>

          <Card title="Карточки для добавления" className="ewc-card-catalog-card">
            {!selectedLayoutSection ? (
              <EmptyState>Сначала выбери раздел</EmptyState>
            ) : !selectedSectionEditable ? (
              <EmptyState>Для этого раздела добавление закрыто</EmptyState>
            ) : (
              <div className="ewc-card-catalog-list">
                {availableCards.map((card) => {
                  const exists = selectedCards.some((item) => item.key === card.key);

                  return (
                    <div key={card.key} className="ewc-catalog-item">
                      <div>
                        <div className="ewc-catalog-title">
                          {sectionIcon(card)}
                          <b>{safeTitle(card, card.key)}</b>
                          <CardBadge card={card} />
                        </div>
                        <p>{card.description || card.key}</p>
                        <code>{card.key}</code>
                      </div>
                      <Button variant="secondary" disabled={exists} onClick={() => addCard(card)}>
                        <Plus size={15} />
                        {exists ? "Добавлена" : "Добавить"}
                      </Button>
                    </div>
                  );
                })}

                {!availableCards.length && (
                  <EmptyState>Нет доступных карточек</EmptyState>
                )}
              </div>
            )}
          </Card>
        </div>
      )}

      <Modal
        open={customModalOpen}
        title={editingCustomId ? "Редактирование custom-раздела" : "Создание custom-раздела"}
        onClose={closeCustomSectionModal}
      >
        <div className="ewc-form-panel ewc-custom-modal-form">
          <div className="ewc-panel-title">
            <Wand2 size={18} />
            <div>
              <b>
                {editingCustomId
                  ? "Редактирование custom-раздела"
                  : "Создание custom-раздела"}
              </b>
              <span>
                Раздел — это контейнер. Карточки добавляются отдельно после
                создания.
              </span>
            </div>
          </div>

          <div className="ewc-colored-grid">
            <div className="ewc-standard-field ewc-field-key">
              <Field label="Key" hint="Только lowercase: custom.analytics или module.sales.">
                <TextInput
                  icon={<Hash size={16} />}
                  value={customForm.key}
                  disabled={Boolean(editingCustomId)}
                  onChange={(event) => updateCustomFormField("key", normalizeCustomKey(event.target.value))}
                  placeholder="custom.analytics"
                />
              </Field>
            </div>

            <div className="ewc-standard-field ewc-field-title">
              <Field label="Название">
                <TextInput
                  value={customForm.title}
                  onChange={(event) => updateCustomFormField("title", event.target.value)}
                  placeholder="Аналитика"
                />
              </Field>
            </div>

            <div className="ewc-standard-field ewc-field-icon">
              <Field label="Иконка">
                <Select
                  className="ewc-icon-select"
                  value={customForm.icon}
                  onChange={(nextValue) => updateCustomFormField("icon", nextValue)}
                  options={ICON_OPTIONS}
                  renderValue={renderIconSelectValue}
                  renderOption={renderIconSelectOption}
                />
              </Field>
            </div>
          </div>

          <div className="ewc-standard-field ewc-field-description">
            <Field label="Описание">
              <TextInput
                multiline
                rows={4}
                value={customForm.description}
                onChange={(event) => updateCustomFormField("description", event.target.value)}
                placeholder="Коротко объясняет, зачем сотруднику этот раздел"
              />
            </Field>
          </div>

          <div className="ewc-custom-preview-card">
            <div className="ewc-custom-preview-icon">
              {sectionIcon(customForm, 22)}
            </div>
            <div className="ewc-custom-preview-copy">
              <span>Предпросмотр раздела</span>
              <b>{customFormTitle || "Название раздела"}</b>
              <p>{customForm.description || "Описание будет видно в каталоге и preview."}</p>
              <code><Hash size={12} /> {customFormKey || "custom.section"}</code>
            </div>
          </div>

          {customFormError && <div className="ewc-form-warning">{customFormError}</div>}

          <div className="ewc-form-actions">
            <Button onClick={saveCustomSection} disabled={Boolean(customFormError)}>
              <Save size={16} />
              {editingCustomId ? "Обновить" : "Создать"}
            </Button>
            <Button variant="secondary" onClick={closeCustomSectionModal}>
              Отмена
            </Button>
          </div>
        </div>
      </Modal>
    </Page>
  );
}
