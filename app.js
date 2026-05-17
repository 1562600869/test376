const API_BASE = '/api';

let state = {
    currentPage: 'dashboard',
    orgData: [],
    okrs: [],
    quarters: [],
    meetings: [],
    surveys: [],
    responses: [],
    evaluations: [],
    selectedOrgId: null,
    collapsedNodes: new Set()
};

async function apiGet(path) {
    const res = await fetch(API_BASE + path);
    return await res.json();
}

async function apiPost(path, data) {
    const res = await fetch(API_BASE + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    });
    return await res.json();
}

async function apiPut(path, data) {
    const res = await fetch(API_BASE + path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    });
    return await res.json();
}

async function apiDelete(path) {
    const res = await fetch(API_BASE + path, {
        method: 'DELETE'
    });
    return await res.json();
}

function init() {
    setupNavigation();
    setupTabs();
    loadAllData();
}

function setupNavigation() {
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', () => {
            const page = item.dataset.page;
            navigateTo(page);
        });
    });
}

function navigateTo(page) {
    state.currentPage = page;
    document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
    document.querySelector(`[data-page="${page}"]`).classList.add('active');
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById(`page-${page}`).classList.add('active');
    
    if (page === 'dashboard') renderDashboard();
    if (page === 'org') renderOrgTree();
    if (page === 'okrs') renderOkrList();
    if (page === 'progress') renderProgressList();
    if (page === 'meetings') renderMeetings();
    if (page === 'surveys') renderSurveys();
    if (page === 'evaluations') renderEvaluations();
}

function setupTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const tab = btn.dataset.tab;
            const container = btn.closest('.okr-tabs, .survey-tabs');
            container.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            
            if (tab === 'okr-list') {
                document.getElementById('tab-okr-list').classList.add('active');
                document.getElementById('tab-okr-tree').classList.remove('active');
            } else if (tab === 'okr-tree') {
                document.getElementById('tab-okr-list').classList.remove('active');
                document.getElementById('tab-okr-tree').classList.add('active');
                renderOkrTree();
            } else if (tab === 'survey-list') {
                document.getElementById('tab-survey-list').classList.add('active');
                document.getElementById('tab-survey-results').classList.remove('active');
            } else if (tab === 'survey-results') {
                document.getElementById('tab-survey-list').classList.remove('active');
                document.getElementById('tab-survey-results').classList.add('active');
                renderSurveyResults();
            }
        });
    });
}

async function loadAllData() {
    try {
        const [org, okrs, quarters, meetings, surveys, evaluations] = await Promise.all([
            apiGet('/org'),
            apiGet('/okrs'),
            apiGet('/quarters'),
            apiGet('/meetings'),
            apiGet('/surveys'),
            apiGet('/evaluations')
        ]);
        
        state.orgData = org.items || [];
        state.okrs = okrs.items || [];
        state.quarters = quarters.items || [];
        state.meetings = meetings.items || [];
        state.surveys = surveys.items || [];
        state.responses = surveys.responses || [];
        state.evaluations = evaluations.items || [];
        
        populateQuarterFilters();
        renderDashboard();
    } catch (e) {
        console.error('加载数据失败:', e);
    }
}

function populateQuarterFilters() {
    const options = state.quarters.map(q => 
        `<option value="${q.id}">${q.name}</option>`
    ).join('');
    
    const okrFilter = document.getElementById('okr-quarter-filter');
    const progressFilter = document.getElementById('progress-quarter-filter');
    if (okrFilter) okrFilter.innerHTML = options;
    if (progressFilter) progressFilter.innerHTML = options;
    
    const activeQuarter = state.quarters.find(q => q.active);
    if (activeQuarter && okrFilter) okrFilter.value = activeQuarter.id;
    if (activeQuarter && progressFilter) progressFilter.value = activeQuarter.id;
}

function renderDashboard() {
    const people = countPeople(state.orgData);
    const activeQuarter = state.quarters.find(q => q.active);
    const activeOkrs = activeQuarter ? state.okrs.filter(o => o.quarterId === activeQuarter.id) : state.okrs;
    const activeSurveys = state.surveys.filter(s => s.status === 'active');
    const pendingEvaluations = state.evaluations.filter(e => e.status !== 'done');
    
    const statEmployees = document.getElementById('stat-employees');
    const statOkrs = document.getElementById('stat-okrs');
    const statSurveys = document.getElementById('stat-surveys');
    const statEvaluations = document.getElementById('stat-evaluations');
    
    if (statEmployees) statEmployees.textContent = people;
    if (statOkrs) statOkrs.textContent = activeOkrs.length;
    if (statSurveys) statSurveys.textContent = activeSurveys.length;
    if (statEvaluations) statEvaluations.textContent = pendingEvaluations.length;
    
    const recentOkrsHtml = activeOkrs.slice(0, 5).map(okr => {
        const progress = calculateOkrProgress(okr);
        return `
            <div class="recent-item">
                <div class="recent-item-title">${okr.objective}</div>
                <div class="recent-item-meta">${okr.ownerName} · 进度 ${progress}%</div>
            </div>
        `;
    }).join('') || '<div class="empty-state"><p>暂无OKR</p></div>';
    
    const recentOkrs = document.getElementById('recent-okrs');
    if (recentOkrs) recentOkrs.innerHTML = recentOkrsHtml;
    
    const upcomingHtml = state.meetings.slice(0, 5).map(m => `
        <div class="recent-item">
            <div class="recent-item-title">${m.managerName} ↔ ${m.employeeName}</div>
            <div class="recent-item-meta">${m.date}</div>
        </div>
    `).join('') || '<div class="empty-state"><p>暂无会议</p></div>';
    
    const upcomingMeetings = document.getElementById('upcoming-meetings');
    if (upcomingMeetings) upcomingMeetings.innerHTML = upcomingHtml;
}

function countPeople(items) {
    let count = 0;
    items.forEach(item => {
        if (item.type === 'person') count++;
        if (item.children) count += countPeople(item.children);
    });
    return count;
}

function calculateOkrProgress(okr) {
    if (!okr.keyResults || okr.keyResults.length === 0) return 0;
    const total = okr.keyResults.reduce((sum, kr) => {
        const progress = kr.target > 0 ? Math.min(100, (kr.current / kr.target) * 100) : 0;
        return sum + progress;
    }, 0);
    return Math.round(total / okr.keyResults.length);
}

function renderOrgTree() {
    const container = document.getElementById('org-tree');
    if (!container) return;
    
    container.innerHTML = renderTreeNode(state.orgData, true);
    
    container.querySelectorAll('.tree-toggle').forEach(toggle => {
        toggle.addEventListener('click', (e) => {
            e.stopPropagation();
            const nodeId = toggle.dataset.id;
            if (state.collapsedNodes.has(nodeId)) {
                state.collapsedNodes.delete(nodeId);
            } else {
                state.collapsedNodes.add(nodeId);
            }
            renderOrgTree();
        });
    });
    
    container.querySelectorAll('.tree-node-content').forEach(node => {
        node.addEventListener('click', () => {
            selectOrgNode(node.dataset.id);
        });
    });
}

function renderTreeNode(items, isRoot = false) {
    return items.map(item => {
        const hasChildren = item.children && item.children.length > 0;
        const isCollapsed = state.collapsedNodes.has(item.id);
        const typeIcons = { company: '🏢', department: '📁', team: '👥', person: '👤' };
        
        return `
            <div class="tree-node ${isRoot ? 'tree-node-root' : ''}">
                <div class="tree-node-content ${state.selectedOrgId === item.id ? 'selected' : ''}" data-id="${item.id}">
                    <span class="tree-toggle" data-id="${item.id}">${hasChildren ? (isCollapsed ? '▶' : '▼') : '•'}</span>
                    <span class="tree-icon">${typeIcons[item.type] || '📄'}</span>
                    <span class="tree-label">${item.name}</span>
                </div>
                ${hasChildren ? `
                    <div class="tree-children ${isCollapsed ? 'collapsed' : ''}">
                        ${renderTreeNode(item.children)}
                    </div>
                ` : ''}
            </div>
        `;
    }).join('');
}

function selectOrgNode(id) {
    state.selectedOrgId = id;
    renderOrgTree();
    renderOrgDetail(id);
}

function findOrgItem(items, id) {
    for (const item of items) {
        if (item.id === id) return item;
        if (item.children) {
            const found = findOrgItem(item.children, id);
            if (found) return found;
        }
    }
    return null;
}

function renderOrgDetail(id) {
    const item = findOrgItem(state.orgData, id);
    if (!item) return;
    
    const typeLabels = { company: '公司', department: '部门', team: '团队', person: '个人' };
    const typeTags = { company: 'tag-company', department: 'tag-department', team: 'tag-team', person: 'tag-person' };
    
    let html = `
        <div class="detail-header">
            <div>
                <h3 class="detail-title">${item.name}</h3>
                <span class="tag ${typeTags[item.type]}">${typeLabels[item.type]}</span>
            </div>
            <div class="detail-actions">
                <button class="btn btn-secondary btn-sm" onclick="showAddOrgModal('${item.id}')">+ 添加子节点</button>
                <button class="btn btn-secondary btn-sm" onclick="showEditOrgModal('${item.id}')">编辑</button>
                <button class="btn btn-danger btn-sm" onclick="deleteOrg('${item.id}')">删除</button>
            </div>
        </div>
        <div class="detail-info">
            ${item.description ? `<div class="info-item"><span class="info-label">描述</span><span class="info-value">${item.description}</span></div>` : ''}
            ${item.title ? `<div class="info-item"><span class="info-label">职位</span><span class="info-value">${item.title}</span></div>` : ''}
            ${item.email ? `<div class="info-item"><span class="info-label">邮箱</span><span class="info-value">${item.email}</span></div>` : ''}
            ${item.managerId ? `<div class="info-item"><span class="info-label">上级ID</span><span class="info-value">${item.managerId}</span></div>` : ''}
        </div>
    `;
    
    if (item.children && item.children.length > 0) {
        html += `
            <div class="detail-section">
                <h4>下属成员 (${item.children.length})</h4>
                <div class="okr-list">
                    ${item.children.map(child => `
                        <div class="okr-card" style="padding: 12px; cursor: pointer;" onclick="selectOrgNode('${child.id}')">
                            <div class="okr-objective" style="font-size: 14px;">${child.name}</div>
                            <span class="tag ${typeTags[child.type]}" style="margin-top: 4px;">${typeLabels[child.type]}</span>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }
    
    const itemOkrs = state.okrs.filter(o => o.ownerId === id);
    if (itemOkrs.length > 0) {
        html += `
            <div class="detail-section">
                <h4>关联OKR (${itemOkrs.length})</h4>
                <div class="okr-list">
                    ${itemOkrs.map(okr => {
                        const progress = calculateOkrProgress(okr);
                        return `
                            <div class="okr-card" style="padding: 12px;">
                                <div class="okr-objective" style="font-size: 14px;">${okr.objective}</div>
                                <div class="okr-meta">
                                    <span>进度: ${progress}%</span>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    }
    
    const orgDetail = document.getElementById('org-detail');
    if (orgDetail) orgDetail.innerHTML = html;
}

function showModal() {
    document.getElementById('modal').classList.remove('hidden');
}

function closeModal() {
    document.getElementById('modal').classList.add('hidden');
}

function showAddOrgModal(parentId = null) {
    const parent = parentId ? findOrgItem(state.orgData, parentId) : null;
    const typeOptions = [
        { value: 'department', label: '部门' },
        { value: 'team', label: '团队' },
        { value: 'person', label: '个人' }
    ];
    
    if (!parent) {
        typeOptions.unshift({ value: 'company', label: '公司' });
    }
    
    document.getElementById('modal-title').textContent = parent ? `在 ${parent.name} 下添加` : '添加组织';
    document.getElementById('modal-body').innerHTML = `
        <form id="add-org-form">
            <div class="form-group">
                <label>类型</label>
                <select class="form-control" name="type" onchange="togglePersonFields(this.value)">
                    ${typeOptions.map(o => `<option value="${o.value}">${o.label}</option>`).join('')}
                </select>
            </div>
            <div class="form-group">
                <label>名称</label>
                <input type="text" class="form-control" name="name" required>
            </div>
            <div class="form-group">
                <label>描述</label>
                <textarea class="form-control" name="description"></textarea>
            </div>
            <div id="person-fields" class="hidden">
                <div class="form-row">
                    <div class="form-group">
                        <label>职位</label>
                        <input type="text" class="form-control" name="title">
                    </div>
                    <div class="form-group">
                        <label>邮箱</label>
                        <input type="email" class="form-control" name="email">
                    </div>
                </div>
                </div>
            </div>
            <input type="hidden" name="parentId" value="${parentId || ''}">
        </form>
    `;
    document.getElementById('modal-footer').innerHTML = `
        <button class="btn btn-secondary" onclick="closeModal()">取消</button>
        <button class="btn btn-primary" onclick="submitAddOrg()">保存</button>
    `;
    showModal();
}

function togglePersonFields(type) {
    const fields = document.getElementById('person-fields');
    if (fields) {
        if (type === 'person') {
            fields.classList.remove('hidden');
        } else {
            fields.classList.add('hidden');
        }
    }
}

async function submitAddOrg() {
    const form = document.getElementById('add-org-form');
    const formData = new FormData(form);
    const data = Object.fromEntries(formData);
    
    if (!data.parentId) delete data.parentId;
    
    try {
        await apiPost('/org', data);
        closeModal();
        const org = await apiGet('/org');
        state.orgData = org.items || [];
        renderOrgTree();
        if (state.currentPage === 'dashboard') renderDashboard();
    } catch (e) {
        alert('添加失败: ' + e.message);
    }
}

function showEditOrgModal(id) {
    const item = findOrgItem(state.orgData, id);
    if (!item) return;
    
    document.getElementById('modal-title').textContent = '编辑';
    document.getElementById('modal-body').innerHTML = `
        <form id="edit-org-form">
            <div class="form-group">
                <label>名称</label>
                <input type="text" class="form-control" name="name" value="${item.name}" required>
            </div>
            <div class="form-group">
                <label>描述</label>
                <textarea class="form-control" name="description">${item.description || ''}</textarea>
            </div>
            ${item.type === 'person' ? `
                <div class="form-row">
                    <div class="form-group">
                        <label>职位</label>
                        <input type="text" class="form-control" name="title" value="${item.title || ''}">
                    </div>
                    <div class="form-group">
                        <label>邮箱</label>
                        <input type="email" class="form-control" name="email" value="${item.email || ''}">
                    </div>
                </div>
            ` : ''}
        </form>
    `;
    document.getElementById('modal-footer').innerHTML = `
        <button class="btn btn-secondary" onclick="closeModal()">取消</button>
        <button class="btn btn-primary" onclick="submitEditOrg('${id}')">保存</button>
    `;
    showModal();
}

async function submitEditOrg(id) {
    const form = document.getElementById('edit-org-form');
    const formData = new FormData(form);
    const data = Object.fromEntries(formData);
    
    try {
        await apiPut(`/org/${id}`, data);
        closeModal();
        const org = await apiGet('/org');
        state.orgData = org.items || [];
        renderOrgTree();
        renderOrgDetail(id);
    } catch (e) {
        alert('编辑失败: ' + e.message);
    }
}

async function deleteOrg(id) {
    if (!confirm('确定要删除吗？删除后无法恢复。')) return;
    
    try {
        await apiDelete(`/org/${id}`);
        const org = await apiGet('/org');
        state.orgData = org.items || [];
        state.selectedOrgId = null;
        renderOrgTree();
        const orgDetail = document.getElementById('org-detail');
        if (orgDetail) orgDetail.innerHTML = '<div class="empty-state"><p>选择左侧节点查看详情</p></div>';
        if (state.currentPage === 'dashboard') renderDashboard();
    } catch (e) {
        alert('删除失败: ' + e.message);
    }
}

function renderOkrList() {
    const quarterFilter = document.getElementById('okr-quarter-filter');
    if (!quarterFilter) return;
    
    const quarterId = quarterFilter.value;
    const filteredOkrs = state.okrs.filter(o => o.quarterId === quarterId);
    
    const html = filteredOkrs.length ? filteredOkrs.map(okr => renderOkrCard(okr)).join('') 
        : '<div class="empty-state"><p>当前季度暂无OKR，点击右上角创建</p></div>';
    
    document.getElementById('okr-list').innerHTML = html;
}

function renderOkrCard(okr) {
    const progress = calculateOkrProgress(okr);
    const parentOkr = okr.parentOkrId ? state.okrs.find(o => o.id === okr.parentOkrId) : null;
    
    return `
        <div class="okr-card">
            <div class="okr-header">
                <div>
                    <div class="okr-objective">${okr.objective}</div>
                    <div class="okr-meta">
                        <span>负责人: ${okr.ownerName}</span>
                        ${parentOkr ? `<span>对齐到: ${parentOkr.objective}</span>` : ''}
                        <span>整体进度: ${progress}%</span>
                    </div>
                </div>
                <div class="okr-actions">
                    <button class="btn btn-secondary btn-sm" onclick="showEditOkrModal('${okr.id}')">编辑</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteOkr('${okr.id}')">删除</button>
                </div>
            </div>
            <div class="key-results">
                ${okr.keyResults.map((kr, idx) => {
                    const krProgress = kr.target > 0 ? Math.min(100, (kr.current / kr.target) * 100) : 0;
                    const progressClass = krProgress >= 80 ? 'success' : krProgress >= 50 ? '' : 'warning';
                    return `
                        <div class="kr-item">
                            <div class="kr-content">
                                <div class="kr-title">KR${idx + 1}: ${kr.title}</div>
                                <div class="kr-progress">
                                    <div class="kr-progress-bar ${progressClass}" style="width: ${krProgress}%"></div>
                                </div>
                                <div class="kr-values">当前: ${kr.current} / 目标: ${kr.target}</div>
                            </div>
                            <div class="kr-percent">${Math.round(krProgress)}%</div>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    `;
}

function getAllOrgItems(items, result = []) {
    items.forEach(item => {
        result.push(item);
        if (item.children) getAllOrgItems(item.children, result);
    });
    return result;
}

function showAddOkrModal() {
    const allItems = getAllOrgItems(state.orgData);
    const quarterId = document.getElementById('okr-quarter-filter').value;
    const quarter = state.quarters.find(q => q.id === quarterId);
    
    document.getElementById('modal-title').textContent = '创建OKR';
    document.getElementById('modal-body').innerHTML = `
        <form id="add-okr-form">
            <div class="form-row">
                <div class="form-group">
                    <label>季度</label>
                    <input type="text" class="form-control" value="${quarter ? quarter.name : ''}" readonly>
                    <input type="hidden" name="quarterId" value="${quarterId}">
                </div>
                <div class="form-group">
                    <label>负责人</label>
                    <select class="form-control" name="ownerId" onchange="updateOwnerName(this)">
                        <option value="">请选择</option>
                        ${allItems.map(item => `<option value="${item.id}" data-name="${item.name}" data-type="${item.type}">${item.name}</option>`).join('')}
                    </select>
                    <input type="hidden" name="ownerName">
                    <input type="hidden" name="ownerType">
                </div>
            </div>
            <div class="form-group">
                <label>对齐到父OKR（可选）</label>
                <select class="form-control" name="parentOkrId">
                    <option value="">无（顶层OKR）</option>
                    ${state.okrs.filter(o => o.quarterId === quarterId).map(o => 
                        `<option value="${o.id}">${o.objective} (${o.ownerName})</option>`
                    ).join('')}
                </select>
            </div>
            <div class="form-group">
                <label>目标 (Objective)</label>
                <input type="text" class="form-control" name="objective" required placeholder="描述要达成的目标">
            </div>
            <div class="form-group">
                <label>关键结果 (Key Results)</label>
                <div id="kr-list" class="dynamic-list">
                    <div class="dynamic-item">
                        <input type="text" class="form-control" name="krTitle" placeholder="KR描述">
                        <input type="number" class="form-control kr-target" name="krTarget" placeholder="目标值" style="width: 100px;">
                    </div>
                </div>
                <button type="button" class="add-btn" onclick="addKrItem()">+ 添加关键结果</button>
            </div>
        </form>
    `;
    document.getElementById('modal-footer').innerHTML = `
        <button class="btn btn-secondary" onclick="closeModal()">取消</button>
        <button class="btn btn-primary" onclick="submitAddOkr()">创建</button>
    `;
    showModal();
}

function updateOwnerName(select) {
    const option = select.options[select.selectedIndex];
    const form = document.getElementById('add-okr-form');
    if (form) {
        form.querySelector('[name="ownerName"]').value = option.dataset.name || '';
        form.querySelector('[name="ownerType"]').value = option.dataset.type || '';
    }
}

function addKrItem() {
    const container = document.getElementById('kr-list');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'dynamic-item';
    div.innerHTML = `
        <input type="text" class="form-control" name="krTitle" placeholder="KR描述">
        <input type="number" class="form-control kr-target" name="krTarget" placeholder="目标值" style="width: 100px;">
        <button type="button" class="remove-btn" onclick="this.parentElement.remove()">×</button>
    `;
    container.appendChild(div);
}

async function submitAddOkr() {
    const form = document.getElementById('add-okr-form');
    const titles = form.querySelectorAll('[name="krTitle"]');
    const targets = form.querySelectorAll('[name="krTarget"]');
    
    const keyResults = [];
    titles.forEach((input, i) => {
        if (input.value.trim()) {
            keyResults.push({
                title: input.value.trim(),
                target: parseFloat(targets[i].value) || 0,
                current: 0
            });
        }
    });
    
    if (keyResults.length === 0) {
        alert('请至少添加一个关键结果');
        return;
    }
    
    const data = {
        quarterId: form.querySelector('[name="quarterId"]').value,
        ownerId: form.querySelector('[name="ownerId"]').value,
        ownerName: form.querySelector('[name="ownerName"]').value,
        ownerType: form.querySelector('[name="ownerType"]').value,
        objective: form.querySelector('[name="objective"]').value,
        parentOkrId: form.querySelector('[name="parentOkrId"]').value || null,
        keyResults
    };
    
    try {
        await apiPost('/okrs', data);
        closeModal();
        const okrs = await apiGet('/okrs');
        state.okrs = okrs.items || [];
        renderOkrList();
        if (state.currentPage === 'dashboard') renderDashboard();
    } catch (e) {
        alert('创建失败: ' + e.message);
    }
}

function showEditOkrModal(id) {
    const okr = state.okrs.find(o => o.id === id);
    if (!okr) return;
    
    const allItems = getAllOrgItems(state.orgData);
    const quarter = state.quarters.find(q => q.id === okr.quarterId);
    
    document.getElementById('modal-title').textContent = '编辑OKR';
    document.getElementById('modal-body').innerHTML = `
        <form id="edit-okr-form">
            <div class="form-row">
                <div class="form-group">
                    <label>季度</label>
                    <input type="text" class="form-control" value="${quarter ? quarter.name : ''}" readonly>
                </div>
                <div class="form-group">
                    <label>负责人</label>
                    <select class="form-control" name="ownerId" onchange="updateEditOwnerName(this)">
                        ${allItems.map(item => `
                            <option value="${item.id}" data-name="${item.name}" data-type="${item.type}" ${item.id === okr.ownerId ? 'selected' : ''}>${item.name}</option>
                        `).join('')}
                    </select>
                    <input type="hidden" name="ownerName" value="${okr.ownerName}">
                    <input type="hidden" name="ownerType" value="${okr.ownerType}">
                </div>
            </div>
            <div class="form-group">
                <label>对齐到父OKR（可选）</label>
                <select class="form-control" name="parentOkrId">
                    <option value="">无（顶层OKR）</option>
                    ${state.okrs.filter(o => o.quarterId === okr.quarterId && o.id !== id).map(o => 
                        `<option value="${o.id}" ${o.id === okr.parentOkrId ? 'selected' : ''}>${o.objective} (${o.ownerName})</option>`
                    ).join('')}
                </select>
            </div>
            <div class="form-group">
                <label>目标 (Objective)</label>
                <input type="text" class="form-control" name="objective" value="${okr.objective}" required>
            </div>
            <div class="form-group">
                <label>关键结果 (Key Results)</label>
                <div id="edit-kr-list" class="dynamic-list">
                    ${okr.keyResults.map((kr, i) => `
                        <div class="dynamic-item">
                            <input type="text" class="form-control" name="krTitle" value="${kr.title}" placeholder="KR描述">
                            <input type="number" class="form-control kr-target" name="krTarget" value="${kr.target}" placeholder="目标值" style="width: 100px;">
                            ${i > 0 ? '<button type="button" class="remove-btn" onclick="this.parentElement.remove()">×</button>' : ''}
                        </div>
                    `).join('')}
                </div>
                <button type="button" class="add-btn" onclick="addEditKrItem()">+ 添加关键结果</button>
            </div>
        </form>
    `;
    document.getElementById('modal-footer').innerHTML = `
        <button class="btn btn-secondary" onclick="closeModal()">取消</button>
        <button class="btn btn-primary" onclick="submitEditOkr('${id}')">保存</button>
    `;
    showModal();
}

function updateEditOwnerName(select) {
    const option = select.options[select.selectedIndex];
    const form = document.getElementById('edit-okr-form');
    if (form) {
        form.querySelector('[name="ownerName"]').value = option.dataset.name || '';
        form.querySelector('[name="ownerType"]').value = option.dataset.type || '';
    }
}

function addEditKrItem() {
    const container = document.getElementById('edit-kr-list');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'dynamic-item';
    div.innerHTML = `
        <input type="text" class="form-control" name="krTitle" placeholder="KR描述">
        <input type="number" class="form-control kr-target" name="krTarget" placeholder="目标值" style="width: 100px;">
        <button type="button" class="remove-btn" onclick="this.parentElement.remove()">×</button>
    `;
    container.appendChild(div);
}

async function submitEditOkr(id) {
    const form = document.getElementById('edit-okr-form');
    const titles = form.querySelectorAll('[name="krTitle"]');
    const targets = form.querySelectorAll('[name="krTarget"]');
    
    const existingOkr = state.okrs.find(o => o.id === id);
    
    const keyResults = [];
    titles.forEach((input, i) => {
        if (input.value.trim()) {
            const existing = existingOkr.keyResults[i] || { current: 0 };
            keyResults.push({
                title: input.value.trim(),
                target: parseFloat(targets[i].value) || 0,
                current: existing.current || 0
            });
        }
    });
    
    const data = {
        ownerId: form.querySelector('[name="ownerId"]').value,
        ownerName: form.querySelector('[name="ownerName"]').value,
        ownerType: form.querySelector('[name="ownerType"]').value,
        objective: form.querySelector('[name="objective"]').value,
        parentOkrId: form.querySelector('[name="parentOkrId"]').value || null,
        keyResults
    };
    
    try {
        await apiPut(`/okrs/${id}`, data);
        closeModal();
        const okrs = await apiGet('/okrs');
        state.okrs = okrs.items || [];
        renderOkrList();
        if (state.currentPage === 'dashboard') renderDashboard();
    } catch (e) {
        alert('编辑失败: ' + e.message);
    }
}

async function deleteOkr(id) {
    if (!confirm('确定要删除这个OKR吗？')) return;
    
    try {
        await apiDelete(`/okrs/${id}`);
        const okrs = await apiGet('/okrs');
        state.okrs = okrs.items || [];
        renderOkrList();
        if (state.currentPage === 'dashboard') renderDashboard();
    } catch (e) {
        alert('删除失败: ' + e.message);
    }
}

async function renderOkrTree() {
    const quarterFilter = document.getElementById('okr-quarter-filter');
    if (!quarterFilter) return;
    const quarterId = quarterFilter.value;
    
    try {
        const response = await apiGet(`/okrs/tree?quarterId=${quarterId}`);
        const tree = response.tree || [];
        
        const html = tree.length ? tree.map(okr => renderOkrTreeNode(okr)).join('')
            : '<div class="empty-state"><p>当前季度暂无OKR</p></div>';
        
        const container = document.getElementById('okr-tree-container');
        if (container) container.innerHTML = html;
    } catch (e) {
        console.error('加载OKR树失败:', e);
        document.getElementById('okr-tree-container').innerHTML = '<div class="empty-state"><p>加载失败</p></div>';
    }
}

function renderOkrTreeNode(okr, level = 0) {
    const children = okr.children || [];
    const progress = calculateOkrProgress(okr);
    
    return `
        <div class="tree-okr-node">
            <div class="tree-okr-content">
                <div class="tree-okr-objective">${okr.objective}</div>
                <div class="tree-okr-meta">${okr.ownerName} · 进度 ${progress}%</div>
            </div>
            ${children.length ? `
                <div class="tree-okr-children">
                    ${children.map(child => renderOkrTreeNode(child, level + 1)).join('')}
                </div>
            ` : ''}
        </div>
    `;
}

function renderProgressList() {
    const quarterFilter = document.getElementById('progress-quarter-filter');
    if (!quarterFilter) return;
    const quarterId = quarterFilter.value;
    const filteredOkrs = state.okrs.filter(o => o.quarterId === quarterId);
    
    const html = filteredOkrs.length ? filteredOkrs.map(okr => {
        const progress = calculateOkrProgress(okr);
        return `
            <div class="progress-card">
                <div class="progress-header">
                    <div>
                        <div class="okr-objective">${okr.objective}</div>
                        <div class="okr-meta">负责人: ${okr.ownerName} · 整体进度: ${progress}%</div>
                    </div>
                </div>
                <div class="key-results">
                    ${okr.keyResults.map((kr, idx) => {
                        const krProgress = kr.target > 0 ? Math.min(100, (kr.current / kr.target) * 100) : 0;
                        const progressClass = krProgress >= 80 ? 'success' : krProgress >= 50 ? '' : 'warning';
                        return `
                            <div class="kr-item">
                                <div class="kr-content">
                                    <div class="kr-title">KR${idx + 1}: ${kr.title}</div>
                                    <div class="kr-progress">
                                        <div class="kr-progress-bar ${progressClass}" style="width: ${krProgress}%"></div>
                                    </div>
                                    <div class="kr-values">
                                        当前: 
                                        <input type="number" class="kr-update-input" value="${kr.current}" 
                                               onchange="updateKrValue('${okr.id}', ${idx}, this.value)"
                                               min="0">
                                        / 目标: ${kr.target}
                                    </div>
                                </div>
                                <div class="kr-percent">${Math.round(krProgress)}%</div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    }).join('') : '<div class="empty-state"><p>当前季度暂无OKR</p></div>';
    
    document.getElementById('progress-list').innerHTML = html;
}

async function updateKrValue(okrId, krIndex, value) {
    const okr = state.okrs.find(o => o.id === okrId);
    if (!okr) return;
    
    const newCurrent = parseFloat(value) || 0;
    okr.keyResults[krIndex].current = newCurrent;
    
    try {
        await apiPut(`/okrs/${okrId}`, { keyResults: okr.keyResults });
        const okrs = await apiGet('/okrs');
        state.okrs = okrs.items || [];
        renderProgressList();
        if (state.currentPage === 'dashboard') renderDashboard();
    } catch (e) {
        alert('更新失败: ' + e.message);
    }
}

function renderMeetings() {
    const container = document.getElementById('meetings-list');
    if (!container) return;
    
    const html = state.meetings.length ? state.meetings.map(m => `
        <div class="meeting-card">
            <div class="meeting-header">
                <div>
                    <div class="meeting-title">${m.managerName} ↔ ${m.employeeName}</div>
                    <div class="meeting-meta">
                        <span>📅 ${m.date}</span>
                    </div>
                </div>
                <div class="detail-actions">
                    <button class="btn btn-secondary btn-sm" onclick="showEditMeetingModal('${m.id}')">编辑</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteMeeting('${m.id}')">删除</button>
                </div>
            </div>
            ${m.topics && m.topics.length ? `
                <div class="meeting-section">
                    <h4>议题</h4>
                    ${m.topics.map(t => `<div class="topic-item">${t}</div>`).join('')}
                </div>
            ` : ''}
            ${m.actionItems && m.actionItems.length ? `
                <div class="meeting-section">
                    <h4>行动项</h4>
                    ${m.actionItems.map(a => `
                        <div class="action-item">
                            <span>${a.title}</span>
                            <span class="action-status status-${a.status || 'pending'}">${getStatusText(a.status)}</span>
                        </div>
                    `).join('')}
                </div>
            ` : ''}
            ${m.notes ? `
                <div class="meeting-section">
                    <h4>备注</h4>
                    <p style="color: #606266; font-size: 14px;">${m.notes}</p>
                </div>
            ` : ''}
        </div>
    `).join('') : '<div class="empty-state"><p>暂无会议记录，点击右上角创建</p></div>';
    
    container.innerHTML = html;
}

function getStatusText(status) {
    const map = { 'pending': '待处理', 'in-progress': '进行中', 'completed': '已完成' };
    return map[status] || '待处理';
}

function showAddMeetingModal() {
    const allItems = getAllOrgItems(state.orgData).filter(i => i.type === 'person');
    
    document.getElementById('modal-title').textContent = '新建一对一会议';
    document.getElementById('modal-body').innerHTML = `
        <form id="add-meeting-form">
            <div class="form-row">
                <div class="form-group">
                    <label>管理者</label>
                    <select class="form-control" name="managerId" onchange="updateManagerName(this)">
                        <option value="">请选择</option>
                        ${allItems.map(p => `<option value="${p.id}" data-name="${p.name}">${p.name}</option>`).join('')}
                    </select>
                    <input type="hidden" name="managerName">
                </div>
                <div class="form-group">
                    <label>下属</label>
                    <select class="form-control" name="employeeId" onchange="updateEmployeeName(this)">
                        <option value="">请选择</option>
                        ${allItems.map(p => `<option value="${p.id}" data-name="${p.name}">${p.name}</option>`).join('')}
                    </select>
                    <input type="hidden" name="employeeName">
                </div>
            </div>
            <div class="form-group">
                <label>日期</label>
                <input type="date" class="form-control" name="date" required>
            </div>
            <div class="form-group">
                <label>议题</label>
                <div id="topic-list" class="dynamic-list">
                    <div class="dynamic-item">
                        <input type="text" class="form-control" name="topic" placeholder="议题内容">
                    </div>
                </div>
                <button type="button" class="add-btn" onclick="addTopicItem()">+ 添加议题</button>
            </div>
            <div class="form-group">
                <label>行动项</label>
                <div id="action-list" class="dynamic-list">
                    <div class="dynamic-item">
                        <input type="text" class="form-control" name="actionTitle" placeholder="行动项内容">
                        <select class="form-control" name="actionStatus" style="width: 120px;">
                            <option value="pending">待处理</option>
                            <option value="in-progress">进行中</option>
                            <option value="completed">已完成</option>
                        </select>
                    </div>
                </div>
                <button type="button" class="add-btn" onclick="addActionItem()">+ 添加行动项</button>
            </div>
            <div class="form-group">
                <label>备注</label>
                <textarea class="form-control" name="notes"></textarea>
            </div>
        </form>
    `;
    document.getElementById('modal-footer').innerHTML = `
        <button class="btn btn-secondary" onclick="closeModal()">取消</button>
        <button class="btn btn-primary" onclick="submitAddMeeting()">创建</button>
    `;
    showModal();
}

function updateManagerName(select) {
    const option = select.options[select.selectedIndex];
    const input = document.querySelector('[name="managerName"]');
    if (input) input.value = option.dataset.name || '';
}

function updateEmployeeName(select) {
    const option = select.options[select.selectedIndex];
    const input = document.querySelector('[name="employeeName"]');
    if (input) input.value = option.dataset.name || '';
}

function addTopicItem() {
    const container = document.getElementById('topic-list');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'dynamic-item';
    div.innerHTML = `
        <input type="text" class="form-control" name="topic" placeholder="议题内容">
        <button type="button" class="remove-btn" onclick="this.parentElement.remove()">×</button>
    `;
    container.appendChild(div);
}

function addActionItem() {
    const container = document.getElementById('action-list');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'dynamic-item';
    div.innerHTML = `
        <input type="text" class="form-control" name="actionTitle" placeholder="行动项内容">
        <select class="form-control" name="actionStatus" style="width: 120px;">
            <option value="pending">待处理</option>
            <option value="in-progress">进行中</option>
            <option value="completed">已完成</option>
        </select>
        <button type="button" class="remove-btn" onclick="this.parentElement.remove()">×</button>
    `;
    container.appendChild(div);
}

async function submitAddMeeting() {
    const form = document.getElementById('add-meeting-form');
    const topics = Array.from(form.querySelectorAll('[name="topic"]')).map(i => i.value.trim()).filter(v => v);
    const actionTitles = form.querySelectorAll('[name="actionTitle"]');
    const actionStatuses = form.querySelectorAll('[name="actionStatus"]');
    
    const actionItems = [];
    actionTitles.forEach((input, i) => {
        if (input.value.trim()) {
            actionItems.push({
                title: input.value.trim(),
                status: actionStatuses[i].value
            });
        }
    });
    
    const data = {
        managerId: form.querySelector('[name="managerId"]').value,
        managerName: form.querySelector('[name="managerName"]').value,
        employeeId: form.querySelector('[name="employeeId"]').value,
        employeeName: form.querySelector('[name="employeeName"]').value,
        date: form.querySelector('[name="date"]').value,
        topics,
        actionItems,
        notes: form.querySelector('[name="notes"]').value
    };
    
    try {
        await apiPost('/meetings', data);
        closeModal();
        const meetings = await apiGet('/meetings');
        state.meetings = meetings.items || [];
        renderMeetings();
    } catch (e) {
        alert('创建失败: ' + e.message);
    }
}

function showEditMeetingModal(id) {
    const meeting = state.meetings.find(m => m.id === id);
    if (!meeting) return;
    
    const allItems = getAllOrgItems(state.orgData).filter(i => i.type === 'person');
    
    document.getElementById('modal-title').textContent = '编辑会议';
    document.getElementById('modal-body').innerHTML = `
        <form id="edit-meeting-form">
            <div class="form-row">
                <div class="form-group">
                    <label>管理者</label>
                    <select class="form-control" name="managerId" onchange="updateEditManagerName(this)">
                        ${allItems.map(p => `
                            <option value="${p.id}" data-name="${p.name}" ${p.id === meeting.managerId ? 'selected' : ''}>${p.name}</option>
                        `).join('')}
                    </select>
                    <input type="hidden" name="managerName" value="${meeting.managerName}">
                </div>
                <div class="form-group">
                    <label>下属</label>
                    <select class="form-control" name="employeeId" onchange="updateEditEmployeeName(this)">
                        ${allItems.map(p => `
                            <option value="${p.id}" data-name="${p.name}" ${p.id === meeting.employeeId ? 'selected' : ''}>${p.name}</option>
                        `).join('')}
                    </select>
                    <input type="hidden" name="employeeName" value="${meeting.employeeName}">
                </div>
            </div>
            <div class="form-group">
                <label>日期</label>
                <input type="date" class="form-control" name="date" value="${meeting.date}" required>
            </div>
            <div class="form-group">
                <label>议题</label>
                <div id="edit-topic-list" class="dynamic-list">
                    ${(meeting.topics || ['']).map((t, i) => `
                        <div class="dynamic-item">
                            <input type="text" class="form-control" name="topic" value="${t}" placeholder="议题内容">
                            ${i > 0 ? '<button type="button" class="remove-btn" onclick="this.parentElement.remove()">×</button>' : ''}
                        </div>
                    `).join('')}
                </div>
                <button type="button" class="add-btn" onclick="addEditTopicItem()">+ 添加议题</button>
            </div>
            <div class="form-group">
                <label>行动项</label>
                <div id="edit-action-list" class="dynamic-list">
                    ${(meeting.actionItems || [{title: '', status: 'pending'}]).map((a, i) => `
                        <div class="dynamic-item">
                            <input type="text" class="form-control" name="actionTitle" value="${a.title}" placeholder="行动项内容">
                            <select class="form-control" name="actionStatus" style="width: 120px;">
                                <option value="pending" ${a.status === 'pending' ? 'selected' : ''}>待处理</option>
                                <option value="in-progress" ${a.status === 'in-progress' ? 'selected' : ''}>进行中</option>
                                <option value="completed" ${a.status === 'completed' ? 'selected' : ''}>已完成</option>
                            </select>
                            ${i > 0 ? '<button type="button" class="remove-btn" onclick="this.parentElement.remove()">×</button>' : ''}
                        </div>
                    `).join('')}
                </div>
                <button type="button" class="add-btn" onclick="addEditActionItem()">+ 添加行动项</button>
            </div>
            <div class="form-group">
                <label>备注</label>
                <textarea class="form-control" name="notes">${meeting.notes || ''}</textarea>
            </div>
        </form>
    `;
    document.getElementById('modal-footer').innerHTML = `
        <button class="btn btn-secondary" onclick="closeModal()">取消</button>
        <button class="btn btn-primary" onclick="submitEditMeeting('${id}')">保存</button>
    `;
    showModal();
}

function updateEditManagerName(select) {
    const option = select.options[select.selectedIndex];
    const input = document.querySelector('#edit-meeting-form [name="managerName"]');
    if (input) input.value = option.dataset.name || '';
}

function updateEditEmployeeName(select) {
    const option = select.options[select.selectedIndex];
    const input = document.querySelector('#edit-meeting-form [name="employeeName"]');
    if (input) input.value = option.dataset.name || '';
}

function addEditTopicItem() {
    const container = document.getElementById('edit-topic-list');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'dynamic-item';
    div.innerHTML = `
        <input type="text" class="form-control" name="topic" placeholder="议题内容">
        <button type="button" class="remove-btn" onclick="this.parentElement.remove()">×</button>
    `;
    container.appendChild(div);
}

function addEditActionItem() {
    const container = document.getElementById('edit-action-list');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'dynamic-item';
    div.innerHTML = `
        <input type="text" class="form-control" name="actionTitle" placeholder="行动项内容">
        <select class="form-control" name="actionStatus" style="width: 120px;">
            <option value="pending">待处理</option>
            <option value="in-progress">进行中</option>
            <option value="completed">已完成</option>
        </select>
        <button type="button" class="remove-btn" onclick="this.parentElement.remove()">×</button>
    `;
    container.appendChild(div);
}

async function submitEditMeeting(id) {
    const form = document.getElementById('edit-meeting-form');
    const topics = Array.from(form.querySelectorAll('[name="topic"]')).map(i => i.value.trim()).filter(v => v);
    const actionTitles = form.querySelectorAll('[name="actionTitle"]');
    const actionStatuses = form.querySelectorAll('[name="actionStatus"]');
    
    const actionItems = [];
    actionTitles.forEach((input, i) => {
        if (input.value.trim()) {
            actionItems.push({
                title: input.value.trim(),
                status: actionStatuses[i].value
            });
        }
    });
    
    const data = {
        managerId: form.querySelector('[name="managerId"]').value,
        managerName: form.querySelector('[name="managerName"]').value,
        employeeId: form.querySelector('[name="employeeId"]').value,
        employeeName: form.querySelector('[name="employeeName"]').value,
        date: form.querySelector('[name="date"]').value,
        topics,
        actionItems,
        notes: form.querySelector('[name="notes"]').value
    };
    
    try {
        await apiPut(`/meetings/${id}`, data);
        closeModal();
        const meetings = await apiGet('/meetings');
        state.meetings = meetings.items || [];
        renderMeetings();
    } catch (e) {
        alert('编辑失败: ' + e.message);
    }
}

async function deleteMeeting(id) {
    if (!confirm('确定要删除这个会议记录吗？')) return;
    
    try {
        await apiDelete(`/meetings/${id}`);
        const meetings = await apiGet('/meetings');
        state.meetings = meetings.items || [];
        renderMeetings();
    } catch (e) {
        alert('删除失败: ' + e.message);
    }
}

function renderSurveys() {
    const container = document.getElementById('surveys-list');
    if (!container) return;
    
    const html = state.surveys.length ? state.surveys.map(s => {
        const responseCount = state.responses.filter(r => r.surveyId === s.id).length;
        return `
            <div class="survey-card">
                <div class="survey-header">
                    <div>
                        <div class="survey-title">${s.name}</div>
                        ${s.description ? `<div class="survey-desc">${s.description}</div>` : ''}
                    </div>
                    <div class="detail-actions">
                        <span class="survey-status status-${s.status}">${s.status === 'active' ? '进行中' : '已结束'}</span>
                    </div>
                </div>
                <div class="survey-questions">
                    ${s.questions.map(q => `<span class="survey-question-tag">${q}</span>`).join('')}
                </div>
                <div class="okr-meta" style="margin-top: 12px;">
                    <span>收到 ${responseCount} 份回复</span>
                    <span>创建于 ${new Date(s.createdAt).toLocaleDateString()}</span>
                </div>
                <div class="detail-actions" style="margin-top: 12px;">
                    <button class="btn btn-secondary btn-sm" onclick="showRespondSurveyModal('${s.id}')">填写调研</button>
                    <button class="btn btn-secondary btn-sm" onclick="toggleSurveyStatus('${s.id}')">${s.status === 'active' ? '结束' : '开启'}</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteSurvey('${s.id}')">删除</button>
                </div>
            </div>
        `;
    }).join('') : '<div class="empty-state"><p>暂无调研，点击右上角创建</p></div>';
    
    container.innerHTML = html;
}

const defaultSurveyQuestions = [
    '工作满意度',
    '团队协作',
    '成长机会',
    '工作与生活平衡',
    '管理层支持',
    '薪酬福利'
];

function showAddSurveyModal() {
    document.getElementById('modal-title').textContent = '创建脉搏调研';
    document.getElementById('modal-body').innerHTML = `
        <form id="add-survey-form">
            <div class="form-group">
                <label>调研名称</label>
                <input type="text" class="form-control" name="name" required placeholder="例如：2025年Q4脉搏调研">
            </div>
            <div class="form-group">
                <label>调研描述</label>
                <textarea class="form-control" name="description" placeholder="简要描述本次调研的目的"></textarea>
            </div>
            <div class="form-group">
                <label>调研问题（1-5分评分）</label>
                <div class="survey-questions" style="margin-bottom: 12px;">
                    ${defaultSurveyQuestions.map((q, i) => `
                        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer;">
                            <input type="checkbox" name="question" value="${q}" checked>
                            <span>${q}</span>
                        </label>
                    `).join('')}
                </div>
                <div id="custom-questions" class="dynamic-list"></div>
                <button type="button" class="add-btn" onclick="addCustomQuestion()">+ 添加自定义问题</button>
            </div>
        </form>
    `;
    document.getElementById('modal-footer').innerHTML = `
        <button class="btn btn-secondary" onclick="closeModal()">取消</button>
        <button class="btn btn-primary" onclick="submitAddSurvey()">创建</button>
    `;
    showModal();
}

function addCustomQuestion() {
    const container = document.getElementById('custom-questions');
    if (!container) return;
    const div = document.createElement('div');
    div.className = 'dynamic-item';
    div.innerHTML = `
        <input type="text" class="form-control" name="customQuestion" placeholder="自定义问题">
        <button type="button" class="remove-btn" onclick="this.parentElement.remove()">×</button>
    `;
    container.appendChild(div);
}

async function submitAddSurvey() {
    const form = document.getElementById('add-survey-form');
    const checkedQuestions = Array.from(form.querySelectorAll('[name="question"]:checked')).map(i => i.value);
    const customQuestions = Array.from(form.querySelectorAll('[name="customQuestion"]')).map(i => i.value.trim()).filter(v => v);
    
    const questions = [...checkedQuestions, ...customQuestions];
    if (questions.length === 0) {
        alert('请至少选择或添加一个问题');
        return;
    }
    
    const data = {
        name: form.querySelector('[name="name"]').value,
        description: form.querySelector('[name="description"]').value,
        questions
    };
    
    try {
        await apiPost('/surveys', data);
        closeModal();
        const surveys = await apiGet('/surveys');
        state.surveys = surveys.items || [];
        state.responses = surveys.responses || [];
        renderSurveys();
        if (state.currentPage === 'dashboard') renderDashboard();
    } catch (e) {
        alert('创建失败: ' + e.message);
    }
}

function showRespondSurveyModal(surveyId) {
    const survey = state.surveys.find(s => s.id === surveyId);
    if (!survey) return;
    
    if (survey.status !== 'active') {
        alert('该调研已结束，无法填写');
        return;
    }
    
    document.getElementById('modal-title').textContent = `填写调研: ${survey.name}`;
    document.getElementById('modal-body').innerHTML = `
        <form id="respond-survey-form">
            <input type="hidden" name="surveyId" value="${surveyId}">
            ${survey.questions.map((q, i) => `
                <div class="form-group">
                    <label>${i + 1}. ${q}</label>
                    <div class="rating-group" data-question="${i}">
                        ${[1,2,3,4,5].map(n => `
                            <span class="rating-star" onclick="setRating(${i}, ${n})" data-rating="${n}">★</span>
                        `).join('')}
                        <input type="hidden" name="answer_${i}" value="0">
                    </div>
                </div>
            `).join('')}
        </form>
        <p style="color: #909399; font-size: 12px; margin-top: 16px;">* 您的回答是匿名的</p>
    `;
    document.getElementById('modal-footer').innerHTML = `
        <button class="btn btn-secondary" onclick="closeModal()">取消</button>
        <button class="btn btn-primary" onclick="submitSurveyResponse()">提交</button>
    `;
    showModal();
}

function setRating(questionIndex, rating) {
    const group = document.querySelector(`[data-question="${questionIndex}"]`);
    if (!group) return;
    group.querySelectorAll('.rating-star').forEach((star, i) => {
        if (i < rating) {
            star.classList.add('active');
        } else {
            star.classList.remove('active');
        }
    });
    const input = group.querySelector(`[name="answer_${questionIndex}"]`);
    if (input) input.value = rating;
}

async function submitSurveyResponse() {
    const form = document.getElementById('respond-survey-form');
    const surveyId = form.querySelector('[name="surveyId"]').value;
    const survey = state.surveys.find(s => s.id === surveyId);
    
    const answers = {};
    let hasEmpty = false;
    survey.questions.forEach((q, i) => {
        const value = parseInt(form.querySelector(`[name="answer_${i}"]`).value);
        if (value === 0) {
            hasEmpty = true;
        }
        answers[i] = value;
    });
    
    if (hasEmpty) {
        alert('请为所有问题评分');
        return;
    }
    
    try {
        await apiPost('/surveys/respond', { surveyId, answers });
        closeModal();
        const surveys = await apiGet('/surveys');
        state.surveys = surveys.items || [];
        state.responses = surveys.responses || [];
        renderSurveys();
        alert('提交成功，感谢您的反馈！');
    } catch (e) {
        alert('提交失败: ' + e.message);
    }
}

async function toggleSurveyStatus(id) {
    const survey = state.surveys.find(s => s.id === id);
    if (!survey) return;
    
    const newStatus = survey.status === 'active' ? 'closed' : 'active';
    try {
        await apiPut(`/surveys/${id}`, { status: newStatus });
        const surveys = await apiGet('/surveys');
        state.surveys = surveys.items || [];
        renderSurveys();
        if (state.currentPage === 'dashboard') renderDashboard();
    } catch (e) {
        alert('操作失败: ' + e.message);
    }
}

async function deleteSurvey(id) {
    if (!confirm('确定要删除这个调研吗？所有回复也将被删除。')) return;
    
    try {
        await apiDelete(`/surveys/${id}`);
        const surveys = await apiGet('/surveys');
        state.surveys = surveys.items || [];
        state.responses = surveys.responses || [];
        renderSurveys();
        if (state.currentPage === 'dashboard') renderDashboard();
    } catch (e) {
        alert('删除失败: ' + e.message);
    }
}

function renderSurveyResults() {
    const container = document.getElementById('survey-results-container');
    if (!container) return;
    
    const activeSurveys = state.surveys;
    
    if (activeSurveys.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>暂无调研数据</p></div>';
        return;
    }
    
    const html = activeSurveys.map(survey => {
        const responses = state.responses.filter(r => r.surveyId === survey.id);
        
        if (responses.length === 0) {
            return `
                <div class="survey-card">
                    <div class="survey-header">
                        <div class="survey-title">${survey.name}</div>
                        <span class="survey-status status-${survey.status}">${survey.status === 'active' ? '进行中' : '已结束'}</span>
                    </div>
                    <p style="color: #909399; margin-top: 12px;">暂无回复数据</p>
                </div>
            `;
        }
        
        const questionScores = {};
        const questionCounts = {};
        const respondentIds = new Set();
        
        responses.forEach(r => {
            const qId = r.questionId;
            if (!questionScores[qId]) {
                questionScores[qId] = 0;
                questionCounts[qId] = 0;
            }
            questionScores[qId] += r.score || 0;
            questionCounts[qId] += 1;
            respondentIds.add(r.id);
        });
        
        const uniqueRespondents = respondentIds.size / survey.questions.length;
        const actualRespondents = Math.round(uniqueRespondents) || 1;
        
        const averages = survey.questions.map((q, i) => {
            const qId = String(i);
            const total = questionScores[qId] || 0;
            const count = questionCounts[qId] || actualRespondents;
            return {
                question: q,
                average: count > 0 ? (total / count).toFixed(1) : '0.0'
            };
        });
        
        const overallAverage = (averages.reduce((sum, a) => sum + parseFloat(a.average), 0) / averages.length).toFixed(1);
        
        return `
            <div class="survey-card">
                <div class="survey-header">
                    <div>
                        <div class="survey-title">${survey.name}</div>
                        ${survey.description ? `<div class="survey-desc">${survey.description}</div>` : ''}
                    </div>
                    <span class="survey-status status-${survey.status}">${survey.status === 'active' ? '进行中' : '已结束'}</span>
                </div>
                <div class="result-summary">
                    <div class="result-item">
                        <div class="result-score">${overallAverage}</div>
                        <div class="result-label">综合评分</div>
                    </div>
                    <div class="result-item">
                        <div class="result-score">${actualRespondents}</div>
                        <div class="result-label">回复人数</div>
                    </div>
                </div>
                <div class="result-chart">
                    ${averages.map(a => `
                        <div class="result-question">
                            <div class="result-question-title">${a.question} - ${a.average}分</div>
                            <div class="result-bars">
                                <div class="result-bar">
                                    <div class="result-bar-fill" style="width: ${(parseFloat(a.average) / 5) * 100}%"></div>
                                    <span class="result-bar-label">${a.average} / 5</span>
                                </div>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }).join('');
    
    container.innerHTML = html;
}

const evaluationDimensions = [
    '工作业绩',
    '工作能力',
    '工作态度',
    '团队协作',
    '创新能力',
    '学习成长'
];

function renderEvaluations() {
    const container = document.getElementById('evaluations-list');
    if (!container) return;
    
    const statusLabels = { 'self': '待自评', 'manager': '待上级评', 'hr': '待HR确认', 'done': '已完成' };
    
    const html = state.evaluations.length ? state.evaluations.map(e => {
        const selfTotal = e.selfScores ? Object.values(e.selfScores).reduce((a, b) => a + b, 0) : 0;
        const managerTotal = e.managerScores ? Object.values(e.managerScores).reduce((a, b) => a + b, 0) : 0;
        
        return `
            <div class="evaluation-card">
                <div class="evaluation-header">
                    <div>
                        <div class="evaluation-title">${e.year}年度绩效评估 - ${e.employeeName}</div>
                        <div class="evaluation-meta">
                            <span>上级: ${e.managerName}</span>
                            ${e.finalScore ? `<span>最终得分: ${e.finalScore}</span>` : ''}
                        </div>
                    </div>
                    <div class="detail-actions">
                        <span class="evaluation-status status-${e.status}">${statusLabels[e.status]}</span>
                    </div>
                </div>
                <div class="evaluation-scores">
                    ${e.selfScores && Object.keys(e.selfScores).length ? `
                        <div class="score-item">
                            <div class="score-label">自评总分</div>
                            <div class="score-value">${selfTotal}</div>
                        </div>
                    ` : ''}
                    ${e.managerScores && Object.keys(e.managerScores).length ? `
                        <div class="score-item">
                            <div class="score-label">上级评分</div>
                            <div class="score-value">${managerTotal}</div>
                        </div>
                    ` : ''}
                </div>
                <div class="detail-actions" style="margin-top: 16px;">
                    <button class="btn btn-secondary btn-sm" onclick="showEvaluationModal('${e.id}')">查看详情</button>
                    ${e.status !== 'done' ? `<button class="btn btn-primary btn-sm" onclick="processEvaluation('${e.id}')">处理评估</button>` : ''}
                </div>
            </div>
        `;
    }).join('') : '<div class="empty-state"><p>暂无评估，点击右上角发起</p></div>';
    
    container.innerHTML = html;
}

function showAddEvaluationModal() {
    const allItems = getAllOrgItems(state.orgData).filter(i => i.type === 'person');
    const currentYear = new Date().getFullYear();
    
    document.getElementById('modal-title').textContent = '发起绩效评估';
    document.getElementById('modal-body').innerHTML = `
        <form id="add-evaluation-form">
            <div class="form-row">
                <div class="form-group">
                    <label>年度</label>
                    <input type="number" class="form-control" name="year" value="${currentYear}" required>
                </div>
                <div class="form-group">
                    <label>员工</label>
                    <select class="form-control" name="employeeId" onchange="updateEvalEmployeeName(this)">
                        <option value="">请选择</option>
                        ${allItems.map(p => `<option value="${p.id}" data-name="${p.name}">${p.name}</option>`).join('')}
                    </select>
                    <input type="hidden" name="employeeName">
                </div>
            </div>
            <div class="form-group">
                <label>上级</label>
                <select class="form-control" name="managerId" onchange="updateEvalManagerName(this)">
                    <option value="">请选择</option>
                    ${allItems.map(p => `<option value="${p.id}" data-name="${p.name}">${p.name}</option>`).join('')}
                </select>
                <input type="hidden" name="managerName">
            </div>
        </form>
    `;
    document.getElementById('modal-footer').innerHTML = `
        <button class="btn btn-secondary" onclick="closeModal()">取消</button>
        <button class="btn btn-primary" onclick="submitAddEvaluation()">发起</button>
    `;
    showModal();
}

function updateEvalEmployeeName(select) {
    const option = select.options[select.selectedIndex];
    document.querySelector('#add-evaluation-form [name="employeeName"]').value = option.dataset.name || '';
}

function updateEvalManagerName(select) {
    const option = select.options[select.selectedIndex];
    document.querySelector('#add-evaluation-form [name="managerName"]').value = option.dataset.name || '';
}

async function submitAddEvaluation() {
    const form = document.getElementById('add-evaluation-form');
    
    const data = {
        year: parseInt(form.querySelector('[name="year"]').value),
        employeeId: form.querySelector('[name="employeeId"]').value,
        employeeName: form.querySelector('[name="employeeName"]').value,
        managerId: form.querySelector('[name="managerId"]').value,
        managerName: form.querySelector('[name="managerName"]').value
    };
    
    try {
        await apiPost('/evaluations', data);
        closeModal();
        const evaluations = await apiGet('/evaluations');
        state.evaluations = evaluations.items || [];
        renderEvaluations();
        if (state.currentPage === 'dashboard') renderDashboard();
    } catch (e) {
        alert('创建失败: ' + e.message);
    }
}

function showEvaluationModal(id) {
    const evaluation = state.evaluations.find(e => e.id === id);
    if (!evaluation) return;
    
    const statusLabels = { 'self': '待自评', 'manager': '待上级评', 'hr': '待HR确认', 'done': '已完成' };
    
    const dimensionMaxScore = 10;
    
    function normalizeScore(score) {
        if (score === undefined || score === null) return 0;
        return Math.min(1, Math.max(0, score / dimensionMaxScore));
    }
    
    const selfNormalized = evaluationDimensions.map((_, i) => 
        normalizeScore(evaluation.selfScores ? evaluation.selfScores[i] : undefined)
    );
    const managerNormalized = evaluationDimensions.map((_, i) => 
        normalizeScore(evaluation.managerScores ? evaluation.managerScores[i] : undefined)
    );
    
    const hasScores = evaluation.selfScores && Object.keys(evaluation.selfScores).length > 0 ||
                      evaluation.managerScores && Object.keys(evaluation.managerScores).length > 0;
    
    let html = `
        <div class="evaluation-detail">
            <h3 style="margin-bottom: 16px;">${evaluation.year}年度绩效评估 - ${evaluation.employeeName}</h3>
            <p style="margin-bottom: 16px;">
                <span class="evaluation-status status-${evaluation.status}">${statusLabels[evaluation.status]}</span>
                <span style="margin-left: 16px; color: #909399;">上级: ${evaluation.managerName}</span>
            </p>
            
            ${hasScores ? `
                <div class="form-group">
                    <label>能力雷达图（归一化后，0-1范围）</label>
                    <div class="radar-chart-container">
                        <canvas id="radarCanvas" width="300" height="300"></canvas>
                    </div>
                </div>
            ` : ''}
            
            <div class="form-group">
                <label>评估维度（满分10分）</label>
                ${evaluationDimensions.map((dim, i) => {
                    const selfScore = evaluation.selfScores ? evaluation.selfScores[i] : undefined;
                    const managerScore = evaluation.managerScores ? evaluation.managerScores[i] : undefined;
                    const selfNorm = selfScore !== undefined ? normalizeScore(selfScore).toFixed(2) : '-';
                    const managerNorm = managerScore !== undefined ? normalizeScore(managerScore).toFixed(2) : '-';
                    return `
                        <div class="score-item" style="margin-bottom: 8px; padding: 8px; background: #f5f7fa; border-radius: 6px;">
                            <div style="display: flex; justify-content: space-between; align-items: center;">
                                <span>${dim}</span>
                                <div>
                                    ${selfScore !== undefined ? 
                                        `<span style="margin-right: 16px;">自评: ${selfScore} (归一化: ${selfNorm})</span>` : ''}
                                    ${managerScore !== undefined ? 
                                        `<span>上级: ${managerScore} (归一化: ${managerNorm})</span>` : ''}
                                </div>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
            
            ${evaluation.selfComments ? `
                <div class="form-group">
                    <label>自评备注</label>
                    <p style="padding: 12px; background: #f5f7fa; border-radius: 6px;">${evaluation.selfComments}</p>
                </div>
            ` : ''}
            
            ${evaluation.managerComments ? `
                <div class="form-group">
                    <label>上级评价</label>
                    <p style="padding: 12px; background: #f5f7fa; border-radius: 6px;">${evaluation.managerComments}</p>
                </div>
            ` : ''}
            
            ${evaluation.hrComments ? `
                <div class="form-group">
                    <label>HR意见</label>
                    <p style="padding: 12px; background: #f5f7fa; border-radius: 6px;">${evaluation.hrComments}</p>
                </div>
            ` : ''}
            
            ${evaluation.finalScore ? `
                <div class="form-group">
                    <label>最终得分</label>
                    <p style="font-size: 24px; font-weight: 600; color: #667eea;">${evaluation.finalScore}</p>
                </div>
            ` : ''}
        </div>
    `;
    
    document.getElementById('modal-title').textContent = '评估详情';
    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('modal-footer').innerHTML = `
        <button class="btn btn-secondary" onclick="closeModal()">关闭</button>
    `;
    showModal();
    
    if (hasScores) {
        setTimeout(() => drawRadarChart(selfNormalized, managerNormalized), 50);
    }
}

function drawRadarChart(selfData, managerData) {
    const canvas = document.getElementById('radarCanvas');
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    const centerX = canvas.width / 2;
    const centerY = canvas.height / 2;
    const radius = 100;
    const numAxes = evaluationDimensions.length;
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    for (let level = 1; level <= 5; level++) {
        const levelRadius = (radius * level) / 5;
        ctx.beginPath();
        for (let i = 0; i < numAxes; i++) {
            const angle = (Math.PI * 2 * i) / numAxes - Math.PI / 2;
            const x = centerX + levelRadius * Math.cos(angle);
            const y = centerY + levelRadius * Math.sin(angle);
            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
        ctx.closePath();
        ctx.strokeStyle = '#e4e7ed';
        ctx.lineWidth = 1;
        ctx.stroke();
    }
    
    for (let i = 0; i < numAxes; i++) {
        const angle = (Math.PI * 2 * i) / numAxes - Math.PI / 2;
        const x = centerX + radius * Math.cos(angle);
        const y = centerY + radius * Math.sin(angle);
        
        ctx.beginPath();
        ctx.moveTo(centerX, centerY);
        ctx.lineTo(x, y);
        ctx.strokeStyle = '#e4e7ed';
        ctx.lineWidth = 1;
        ctx.stroke();
        
        const labelX = centerX + (radius + 20) * Math.cos(angle);
        const labelY = centerY + (radius + 20) * Math.sin(angle);
        ctx.fillStyle = '#606266';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(evaluationDimensions[i], labelX, labelY);
    }
    
    function drawPolygon(data, color, fillColor) {
        ctx.beginPath();
        for (let i = 0; i < numAxes; i++) {
            const angle = (Math.PI * 2 * i) / numAxes - Math.PI / 2;
            const value = data[i] || 0;
            const x = centerX + radius * value * Math.cos(angle);
            const y = centerY + radius * value * Math.sin(angle);
            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
        ctx.closePath();
        ctx.fillStyle = fillColor;
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
        
        for (let i = 0; i < numAxes; i++) {
            const angle = (Math.PI * 2 * i) / numAxes - Math.PI / 2;
            const value = data[i] || 0;
            const x = centerX + radius * value * Math.cos(angle);
            const y = centerY + radius * value * Math.sin(angle);
            ctx.beginPath();
            ctx.arc(x, y, 4, 0, Math.PI * 2);
            ctx.fillStyle = color;
            ctx.fill();
        }
    }
    
    drawPolygon(managerData, '#667eea', 'rgba(102, 126, 234, 0.2)');
    drawPolygon(selfData, '#67c23a', 'rgba(103, 194, 58, 0.2)');
    
    const legendY = 20;
    ctx.fillStyle = '#67c23a';
    ctx.fillRect(20, legendY - 6, 16, 12);
    ctx.fillStyle = '#303133';
    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('自评', 42, legendY + 4);
    
    ctx.fillStyle = '#667eea';
    ctx.fillRect(100, legendY - 6, 16, 12);
    ctx.fillStyle = '#303133';
    ctx.fillText('上级评', 122, legendY + 4);
}

function processEvaluation(id) {
    const evaluation = state.evaluations.find(e => e.id === id);
    if (!evaluation) return;
    
    let title = '';
    let html = '';
    
    if (evaluation.status === 'self') {
        title = '自评';
        html = `
            <form id="eval-form">
                <input type="hidden" name="status" value="manager">
                <div class="form-group">
                    <label>请为以下维度评分（1-10分）</label>
                    ${evaluationDimensions.map((dim, i) => `
                        <div class="dynamic-item" style="margin-bottom: 12px;">
                            <span style="width: 120px;">${dim}</span>
                            <input type="number" class="form-control" name="score_${i}" min="1" max="10" value="5" required style="width: 100px;">
                        </div>
                    `).join('')}
                </div>
                <div class="form-group">
                    <label>自评备注</label>
                    <textarea class="form-control" name="selfComments" placeholder="请输入自评备注"></textarea>
                </div>
            </form>
        `;
    } else if (evaluation.status === 'manager') {
        title = '上级评价';
        html = `
            <form id="eval-form">
                <input type="hidden" name="status" value="hr">
                <div class="form-group">
                    <label>请为以下维度评分（1-10分）</label>
                    ${evaluationDimensions.map((dim, i) => `
                        <div class="dynamic-item" style="margin-bottom: 12px;">
                            <span style="width: 120px;">${dim}</span>
                            <input type="number" class="form-control" name="score_${i}" min="1" max="10" value="5" required style="width: 100px;">
                            ${evaluation.selfScores && evaluation.selfScores[i] !== undefined ? 
                                `<span style="margin-left: 12px; color: #909399;">自评: ${evaluation.selfScores[i]}</span>` : ''}
                        </div>
                    `).join('')}
                </div>
                <div class="form-group">
                    <label>上级评价</label>
                    <textarea class="form-control" name="managerComments" placeholder="请输入上级评价"></textarea>
                </div>
            </form>
        `;
    } else if (evaluation.status === 'hr') {
        title = 'HR确认';
        const selfTotal = evaluation.selfScores ? Object.values(evaluation.selfScores).reduce((a, b) => a + b, 0) : 0;
        const managerTotal = evaluation.managerScores ? Object.values(evaluation.managerScores).reduce((a, b) => a + b, 0) : 0;
        const finalScore = Math.round((selfTotal + managerTotal) / 2);
        
        html = `
            <form id="eval-form">
                <input type="hidden" name="status" value="done">
                <input type="hidden" name="finalScore" value="${finalScore}">
                <div class="form-group">
                    <label>评估结果</label>
                    <p style="padding: 12px; background: #f5f7fa; border-radius: 6px;">
                        自评总分: ${selfTotal} | 上级总分: ${managerTotal} | 最终得分: <strong style="color: #667eea;">${finalScore}</strong>
                    </p>
                </div>
                <div class="form-group">
                    <label>HR意见</label>
                    <textarea class="form-control" name="hrComments" placeholder="请输入HR意见"></textarea>
                </div>
            </form>
        `;
    }
    
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('modal-footer').innerHTML = `
        <button class="btn btn-secondary" onclick="closeModal()">取消</button>
        <button class="btn btn-primary" onclick="submitEvaluation('${id}')">提交</button>
    `;
    showModal();
}

async function submitEvaluation(id) {
    const form = document.getElementById('eval-form');
    const evaluation = state.evaluations.find(e => e.id === id);
    if (!evaluation) return;
    
    const data = {
        status: form.querySelector('[name="status"]').value
    };
    
    if (evaluation.status === 'self') {
        const selfScores = {};
        evaluationDimensions.forEach((_, i) => {
            const input = form.querySelector(`[name="score_${i}"]`);
            if (input) selfScores[i] = parseInt(input.value) || 0;
        });
        data.selfScores = selfScores;
        data.selfComments = form.querySelector('[name="selfComments"]').value;
    } else if (evaluation.status === 'manager') {
        const managerScores = {};
        evaluationDimensions.forEach((_, i) => {
            const input = form.querySelector(`[name="score_${i}"]`);
            if (input) managerScores[i] = parseInt(input.value) || 0;
        });
        data.managerScores = managerScores;
        data.managerComments = form.querySelector('[name="managerComments"]').value;
    } else if (evaluation.status === 'hr') {
        data.finalScore = parseInt(form.querySelector('[name="finalScore"]').value);
        data.hrComments = form.querySelector('[name="hrComments"]').value;
    }
    
    try {
        await apiPut(`/evaluations/${id}`, data);
        closeModal();
        const evaluations = await apiGet('/evaluations');
        state.evaluations = evaluations.items || [];
        renderEvaluations();
        if (state.currentPage === 'dashboard') renderDashboard();
    } catch (e) {
        alert('提交失败: ' + e.message);
    }
}

async function deleteEvaluation(id) {
    if (!confirm('确定要删除这个评估吗？')) return;
    
    try {
        await apiDelete(`/evaluations/${id}`);
        const evaluations = await apiGet('/evaluations');
        state.evaluations = evaluations.items || [];
        renderEvaluations();
        if (state.currentPage === 'dashboard') renderDashboard();
    } catch (e) {
        alert('删除失败: ' + e.message);
    }
}

document.addEventListener('DOMContentLoaded', init);
