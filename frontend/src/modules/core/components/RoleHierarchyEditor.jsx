import React, {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import Button from "../../../shared/ui/Button";

const MIN_SCALE = 0.45;
const MAX_SCALE = 1.8;
const ROOT_TOP_OFFSET = 54;
const CONNECTOR_MIN_TRUNK = 24;

function makeParentMap(roles) {
    return Object.fromEntries(roles.map((role) => [String(role.id), role.parent_id]));
}

function buildTree(roles, parentMap, actorRoleId) {
    const byId = new Map(roles.map((role) => [role.id, role]));
    const children = new Map();

    for (const role of roles) {
        const parentId = parentMap[String(role.id)];
        if (!children.has(parentId)) children.set(parentId, []);
        children.get(parentId).push(role);
    }

    for (const items of children.values()) {
        items.sort((left, right) => left.name.localeCompare(right.name) || left.id - right.id);
    }

    const root = byId.get(actorRoleId)
        || roles.find((role) => !byId.has(parentMap[String(role.id)]))
        || roles[0];

    function visit(role, trail = new Set()) {
        if (!role || trail.has(role.id)) return null;
        const nextTrail = new Set(trail);
        nextTrail.add(role.id);
        return {
            role,
            children: (children.get(role.id) || [])
                .map((child) => visit(child, nextTrail))
                .filter(Boolean),
        };
    }

    return visit(root);
}

function collectConnectorGroups(item, result = []) {
    if (!item) return result;
    if (item.children.length) {
        result.push({
            parentId: item.role.id,
            childIds: item.children.map((child) => child.role.id),
        });
    }
    for (const child of item.children) collectConnectorGroups(child, result);
    return result;
}

function createsCycle(sourceId, targetId, parentMap) {
    let current = targetId;
    const visited = new Set();

    while (current !== null && current !== undefined) {
        if (current === sourceId) return true;
        if (visited.has(current)) return true;
        visited.add(current);
        current = parentMap[String(current)];
    }

    return false;
}

function HierarchyNode({
    item,
    canEdit,
    draggedRoleId,
    dropTargetId,
    registerNode,
    onDragStart,
    onDragEnd,
    onDragEnter,
    onDrop,
}) {
    const { role, children } = item;
    const draggable = canEdit && !!role.can_manage;

    return (
        <li>
            <div
                ref={(element) => registerNode(role, element)}
                data-role-id={role.id}
                className={[
                    "role-hierarchy-node",
                    role.is_actor_role ? "role-hierarchy-node-root" : "",
                    children.length ? "role-hierarchy-node-has-children" : "",
                    draggable ? "role-hierarchy-node-draggable" : "",
                    draggedRoleId === role.id ? "role-hierarchy-node-dragging" : "",
                    dropTargetId === role.id ? "role-hierarchy-node-drop-target" : "",
                ].filter(Boolean).join(" ")}
                draggable={draggable}
                onDragStart={(event) => onDragStart(event, role)}
                onDragEnd={onDragEnd}
                onDragEnter={(event) => onDragEnter(event, role)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => onDrop(event, role)}
                title={draggable ? "Зажми ЛКМ и перетащи роль на нового родителя" : "Эта роль недоступна для перемещения"}
            >
                <div className="role-hierarchy-node-title">{role.name}</div>
                <div className="role-hierarchy-node-meta">
                    {role.is_actor_role ? "Ваша роль" : `Флагов: ${role.flags?.length || 0}`}
                </div>
                {role.description ? (
                    <div className="role-hierarchy-node-description">{role.description}</div>
                ) : null}
            </div>

            {children.length ? (
                <ul>
                    {children.map((child) => (
                        <HierarchyNode
                            key={child.role.id}
                            item={child}
                            canEdit={canEdit}
                            draggedRoleId={draggedRoleId}
                            dropTargetId={dropTargetId}
                            registerNode={registerNode}
                            onDragStart={onDragStart}
                            onDragEnd={onDragEnd}
                            onDragEnter={onDragEnter}
                            onDrop={onDrop}
                        />
                    ))}
                </ul>
            ) : null}
        </li>
    );
}

export default function RoleHierarchyEditor({ roles, actorRoleId, canEdit, onSave }) {
    const viewportRef = useRef(null);
    const worldRef = useRef(null);
    const treeRef = useRef(null);
    const rootNodeRef = useRef(null);
    const nodeRefs = useRef(new Map());
    const panRef = useRef(null);
    const scaleRef = useRef(1);
    const offsetRef = useRef({ x: 0, y: 0 });
    const originalParents = useMemo(() => makeParentMap(roles), [roles]);
    const [parentMap, setParentMap] = useState(originalParents);
    const [draggedRoleId, setDraggedRoleId] = useState(null);
    const [dropTargetId, setDropTargetId] = useState(null);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [scale, setScale] = useState(1);
    const [connectorLayout, setConnectorLayout] = useState({ width: 0, height: 0, paths: [] });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        setParentMap(originalParents);
        setError("");
    }, [originalParents]);

    useEffect(() => {
        scaleRef.current = scale;
    }, [scale]);

    useEffect(() => {
        offsetRef.current = offset;
    }, [offset]);

    const tree = useMemo(
        () => buildTree(roles, parentMap, actorRoleId),
        [roles, parentMap, actorRoleId],
    );

    const connectorGroups = useMemo(() => collectConnectorGroups(tree), [tree]);

    const changes = useMemo(() => roles
        .filter((role) => parentMap[String(role.id)] !== originalParents[String(role.id)])
        .map((role) => ({
            role_id: role.id,
            parent_id: parentMap[String(role.id)],
        })), [roles, parentMap, originalParents]);

    const registerNode = useCallback((role, element) => {
        if (element) {
            nodeRefs.current.set(role.id, element);
            if (role.is_actor_role) rootNodeRef.current = element;
            return;
        }

        nodeRefs.current.delete(role.id);
        if (role.is_actor_role) rootNodeRef.current = null;
    }, []);

    const applyView = useCallback((nextScale, nextOffset) => {
        scaleRef.current = nextScale;
        offsetRef.current = nextOffset;
        setScale(nextScale);
        setOffset(nextOffset);
    }, []);

    const updateConnectors = useCallback(() => {
        const world = worldRef.current;
        const treeElement = treeRef.current;
        if (!world || !treeElement || !connectorGroups.length) {
            setConnectorLayout({
                width: world?.scrollWidth || 0,
                height: world?.scrollHeight || 0,
                paths: [],
            });
            return;
        }

        const currentScale = scaleRef.current || 1;
        const worldRect = world.getBoundingClientRect();

        function nodePoint(roleId) {
            const element = nodeRefs.current.get(roleId);
            if (!element) return null;
            const rect = element.getBoundingClientRect();
            return {
                x: (rect.left + rect.width / 2 - worldRect.left) / currentScale,
                top: (rect.top - worldRect.top) / currentScale,
                bottom: (rect.bottom - worldRect.top) / currentScale,
            };
        }

        const paths = [];

        for (const group of connectorGroups) {
            const parent = nodePoint(group.parentId);
            const children = group.childIds.map(nodePoint).filter(Boolean);
            if (!parent || !children.length) continue;

            if (children.length === 1) {
                const child = children[0];
                paths.push({
                    key: `${group.parentId}:single:${group.childIds[0]}`,
                    d: `M ${parent.x} ${parent.bottom} V ${child.top}`,
                });
                continue;
            }

            const nearestChildTop = Math.min(...children.map((child) => child.top));
            const availableGap = Math.max(0, nearestChildTop - parent.bottom);
            const junctionY = parent.bottom + Math.max(
                CONNECTOR_MIN_TRUNK,
                availableGap / 2,
            );
            const boundedJunctionY = Math.min(
                nearestChildTop - CONNECTOR_MIN_TRUNK,
                junctionY,
            );
            const childXs = children.map((child) => child.x);
            const minX = Math.min(...childXs);
            const maxX = Math.max(...childXs);

            paths.push({
                key: `${group.parentId}:trunk`,
                d: `M ${parent.x} ${parent.bottom} V ${boundedJunctionY}`,
            });
            paths.push({
                key: `${group.parentId}:rail`,
                d: `M ${minX} ${boundedJunctionY} H ${maxX}`,
            });

            children.forEach((child, index) => {
                paths.push({
                    key: `${group.parentId}:branch:${group.childIds[index]}`,
                    d: `M ${child.x} ${boundedJunctionY} V ${child.top}`,
                });
            });
        }

        setConnectorLayout({
            width: Math.max(world.scrollWidth, treeElement.scrollWidth),
            height: Math.max(world.scrollHeight, treeElement.scrollHeight),
            paths,
        });
    }, [connectorGroups]);

    const scheduleConnectorUpdate = useCallback(() => {
        window.requestAnimationFrame(updateConnectors);
    }, [updateConnectors]);

    const zoomAtPoint = useCallback((requestedScale, clientX, clientY) => {
        const viewport = viewportRef.current;
        if (!viewport) return;

        const rect = viewport.getBoundingClientRect();
        const currentScale = scaleRef.current;
        const currentOffset = offsetRef.current;
        const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, requestedScale));
        if (nextScale === currentScale) return;

        const cursorX = clientX - rect.left;
        const cursorY = clientY - rect.top;
        const worldX = (cursorX - currentOffset.x) / currentScale;
        const worldY = (cursorY - currentOffset.y) / currentScale;

        applyView(nextScale, {
            x: cursorX - worldX * nextScale,
            y: cursorY - worldY * nextScale,
        });
    }, [applyView]);

    const centerRoot = useCallback((centerVertically = true) => {
        const viewport = viewportRef.current;
        const rootNode = rootNodeRef.current;
        if (!viewport || !rootNode) return;

        const viewportRect = viewport.getBoundingClientRect();
        const rootRect = rootNode.getBoundingClientRect();
        const currentOffset = offsetRef.current;
        const correctionX = viewportRect.left + viewportRect.width / 2
            - (rootRect.left + rootRect.width / 2);
        const correctionY = centerVertically
            ? viewportRect.top + ROOT_TOP_OFFSET - rootRect.top
            : 0;
        const nextOffset = {
            x: currentOffset.x + correctionX,
            y: currentOffset.y + correctionY,
        };

        offsetRef.current = nextOffset;
        setOffset(nextOffset);
    }, []);

    useLayoutEffect(() => {
        let secondFrame = 0;
        const firstFrame = window.requestAnimationFrame(() => {
            updateConnectors();
            centerRoot(true);
            secondFrame = window.requestAnimationFrame(updateConnectors);
        });
        return () => {
            window.cancelAnimationFrame(firstFrame);
            if (secondFrame) window.cancelAnimationFrame(secondFrame);
        };
    }, [tree, centerRoot, updateConnectors]);

    useEffect(() => {
        const treeElement = treeRef.current;
        if (!treeElement) return undefined;

        const resizeObserver = new ResizeObserver(scheduleConnectorUpdate);
        resizeObserver.observe(treeElement);
        for (const element of nodeRefs.current.values()) resizeObserver.observe(element);
        window.addEventListener("resize", scheduleConnectorUpdate);

        return () => {
            resizeObserver.disconnect();
            window.removeEventListener("resize", scheduleConnectorUpdate);
        };
    }, [tree, scheduleConnectorUpdate]);

    useEffect(() => {
        const viewport = viewportRef.current;
        if (!viewport) return undefined;

        function handleViewportWheel(event) {
            const rect = viewport.getBoundingClientRect();
            const inside = event.clientX >= rect.left
                && event.clientX <= rect.right
                && event.clientY >= rect.top
                && event.clientY <= rect.bottom;
            if (!inside) return;

            event.preventDefault();
            event.stopPropagation();
            const direction = event.deltaY > 0 ? 0.9 : 1.1;
            zoomAtPoint(scaleRef.current * direction, event.clientX, event.clientY);
        }

        viewport.addEventListener("wheel", handleViewportWheel, { passive: false });
        return () => viewport.removeEventListener("wheel", handleViewportWheel);
    }, [zoomAtPoint]);

    function handleDragStart(event, role) {
        if (!canEdit || !role.can_manage) {
            event.preventDefault();
            return;
        }
        setDraggedRoleId(role.id);
        setError("");
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", String(role.id));
    }

    function handleDragEnd() {
        setDraggedRoleId(null);
        setDropTargetId(null);
    }

    function handleDragEnter(event, role) {
        event.preventDefault();
        if (draggedRoleId && draggedRoleId !== role.id) {
            setDropTargetId(role.id);
        }
    }

    function handleDrop(event, targetRole) {
        event.preventDefault();
        const sourceId = Number(event.dataTransfer.getData("text/plain") || draggedRoleId);
        setDropTargetId(null);
        setDraggedRoleId(null);

        if (!sourceId || sourceId === targetRole.id) return;
        const sourceRole = roles.find((role) => role.id === sourceId);
        if (!canEdit || !sourceRole?.can_manage) {
            setError("Эту роль нельзя перемещать");
            return;
        }
        if (createsCycle(sourceId, targetRole.id, parentMap)) {
            setError("Нельзя переместить роль внутрь её собственного поддерева");
            return;
        }

        setError("");
        setParentMap((current) => ({
            ...current,
            [String(sourceId)]: targetRole.id,
        }));
    }

    function handlePointerDown(event) {
        if (event.button !== 0 || event.target.closest(".role-hierarchy-node, button")) return;
        panRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            offsetX: offsetRef.current.x,
            offsetY: offsetRef.current.y,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
    }

    function handlePointerMove(event) {
        const pan = panRef.current;
        if (!pan || pan.pointerId !== event.pointerId) return;
        const nextOffset = {
            x: pan.offsetX + event.clientX - pan.startX,
            y: pan.offsetY + event.clientY - pan.startY,
        };
        offsetRef.current = nextOffset;
        setOffset(nextOffset);
    }

    function handlePointerUp(event) {
        if (panRef.current?.pointerId === event.pointerId) {
            panRef.current = null;
            event.currentTarget.releasePointerCapture(event.pointerId);
        }
    }

    function zoomFromCenter(direction) {
        const viewport = viewportRef.current;
        if (!viewport) return;
        const rect = viewport.getBoundingClientRect();
        zoomAtPoint(
            scaleRef.current + direction * 0.1,
            rect.left + rect.width / 2,
            rect.top + rect.height / 2,
        );
    }

    function resetView() {
        applyView(1, offsetRef.current);
        window.requestAnimationFrame(() => centerRoot(true));
    }

    function resetChanges() {
        setParentMap(originalParents);
        setError("");
    }

    async function saveChanges() {
        if (!changes.length || saving) return;
        setSaving(true);
        setError("");
        try {
            await onSave(changes);
        } catch (err) {
            setError(err.message || "Не удалось сохранить иерархию");
        } finally {
            setSaving(false);
        }
    }

    return (
        <div className="role-hierarchy-editor">
            <div className="role-hierarchy-toolbar">
                <div>
                    <strong>Дерево ролей</strong>
                    <span>Перетащи роль на другую роль, чтобы сделать её дочерней.</span>
                </div>
                <div className="role-hierarchy-toolbar-actions">
                    <Button type="button" variant="secondary" onClick={() => zoomFromCenter(1)}>+</Button>
                    <Button type="button" variant="secondary" onClick={() => zoomFromCenter(-1)}>−</Button>
                    <Button type="button" variant="secondary" onClick={resetView}>Центр</Button>
                    {changes.length ? (
                        <Button type="button" variant="secondary" onClick={resetChanges}>Сбросить</Button>
                    ) : null}
                    {canEdit ? (
                        <Button type="button" onClick={saveChanges} disabled={!changes.length || saving}>
                            {saving ? "Сохранение..." : `Сохранить${changes.length ? ` (${changes.length})` : ""}`}
                        </Button>
                    ) : null}
                </div>
            </div>

            {error ? <div className="role-hierarchy-error">{error}</div> : null}

            <div
                ref={viewportRef}
                className="role-hierarchy-viewport"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
            >
                <div
                    ref={worldRef}
                    className="role-hierarchy-world"
                    style={{
                        transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
                    }}
                >
                    {tree ? (
                        <>
                            <svg
                                className="role-hierarchy-connectors"
                                width={connectorLayout.width}
                                height={connectorLayout.height}
                                aria-hidden="true"
                            >
                                {connectorLayout.paths.map((path) => (
                                    <path key={path.key} d={path.d} />
                                ))}
                            </svg>
                            <div ref={treeRef} className="role-hierarchy-tree">
                                <ul>
                                    <HierarchyNode
                                        item={tree}
                                        canEdit={canEdit}
                                        draggedRoleId={draggedRoleId}
                                        dropTargetId={dropTargetId}
                                        registerNode={registerNode}
                                        onDragStart={handleDragStart}
                                        onDragEnd={handleDragEnd}
                                        onDragEnter={handleDragEnter}
                                        onDrop={handleDrop}
                                    />
                                </ul>
                            </div>
                        </>
                    ) : (
                        <div className="role-hierarchy-empty">Ролей пока нет</div>
                    )}
                </div>
            </div>

            <div className="role-hierarchy-help">
                ЛКМ по пустому полю — перемещение карты. Колесо над картой — только масштаб карты. Перетаскивание карточки — смена родителя.
            </div>
        </div>
    );
}
