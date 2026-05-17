#!/usr/bin/env python3
import http.server
import socketserver
import json
import os
import urllib.parse
import uuid
import hashlib
from datetime import datetime

PORT = 8080
DATA_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')
STATIC_DIR = os.path.dirname(os.path.abspath(__file__))

DATA_FILES = {
    'org': 'org.json',
    'okrs': 'okrs.json',
    'meetings': 'meetings.json',
    'surveys': 'surveys.json',
    'evaluations': 'evaluations.json',
    'quarters': 'quarters.json',
    'sessions': 'sessions.json'
}

sessions = {}


def init_data():
    if not os.path.exists(DATA_DIR):
        os.makedirs(DATA_DIR)
    
    default_company = {
        'id': 'company_root',
        'type': 'company',
        'name': '智启科技有限公司',
        'children': [],
        'description': '创新驱动的科技公司'
    }
    
    default_data = {
        'org': {'items': [default_company]},
        'okrs': {'items': []},
        'meetings': {'items': []},
        'surveys': {'items': [], 'responses': []},
        'evaluations': {'items': []},
        'quarters': {
            'items': [
                {'id': '2025-Q1', 'name': '2025年第一季度', 'year': 2025, 'quarter': 1, 'active': False},
                {'id': '2025-Q2', 'name': '2025年第二季度', 'year': 2025, 'quarter': 2, 'active': False},
                {'id': '2025-Q3', 'name': '2025年第三季度', 'year': 2025, 'quarter': 3, 'active': False},
                {'id': '2025-Q4', 'name': '2025年第四季度', 'year': 2025, 'quarter': 4, 'active': True},
                {'id': '2026-Q1', 'name': '2026年第一季度', 'year': 2026, 'quarter': 1, 'active': False}
            ]
        },
        'sessions': {'items': {}}
    }
    
    for key, filename in DATA_FILES.items():
        filepath = os.path.join(DATA_DIR, filename)
        if not os.path.exists(filepath):
            with open(filepath, 'w', encoding='utf-8') as f:
                json.dump(default_data[key], f, ensure_ascii=False, indent=2)


def load_data(key):
    filepath = os.path.join(DATA_DIR, DATA_FILES[key])
    with open(filepath, 'r', encoding='utf-8') as f:
        return json.load(f)


def save_data(key, data):
    filepath = os.path.join(DATA_DIR, DATA_FILES[key])
    with open(filepath, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def generate_id():
    return str(uuid.uuid4())[:8]


def get_session_id(headers):
    cookie = headers.get('Cookie', '')
    for part in cookie.split(';'):
        part = part.strip()
        if part.startswith('session_id='):
            return part[11:]
    return None


def get_or_create_session(self):
    session_id = get_session_id(self.headers)
    if session_id and session_id in sessions:
        return session_id, sessions[session_id]
    
    session_id = generate_id()
    sessions[session_id] = {
        'created_at': datetime.now().isoformat(),
        'team_id': None
    }
    save_sessions()
    return session_id, sessions[session_id]


def save_sessions():
    filepath = os.path.join(DATA_DIR, DATA_FILES['sessions'])
    with open(filepath, 'w', encoding='utf-8') as f:
        json.dump({'items': sessions}, f, ensure_ascii=False, indent=2)


def load_sessions():
    global sessions
    filepath = os.path.join(DATA_DIR, DATA_FILES['sessions'])
    if os.path.exists(filepath):
        with open(filepath, 'r', encoding='utf-8') as f:
            data = json.load(f)
            sessions = data.get('items', {})


def build_okr_tree(okrs):
    parent_map = {}
    for okr in okrs:
        parent_id = okr.get('parentOkrId')
        if parent_id not in parent_map:
            parent_map[parent_id] = []
        parent_map[parent_id].append(okr)
    
    def build_tree(parent_id=None):
        children = parent_map.get(parent_id, [])
        result = []
        for okr in children:
            node = dict(okr)
            node['children'] = build_tree(okr['id'])
            result.append(node)
        return result
    
    return build_tree(None)


def calculate_okr_progress(okr):
    if not okr.get('keyResults') or len(okr['keyResults']) == 0:
        return 0
    total = sum(min(100, (kr.get('current', 0) / kr.get('target', 1)) * 100) for kr in okr['keyResults'])
    return round(total / len(okr['keyResults']))


def find_person_team_id(org_items, person_id):
    for item in org_items:
        if item.get('id') == person_id and item.get('type') == 'person':
            return item.get('parentId')
        if item.get('children'):
            result = find_person_team_id(item['children'], person_id)
            if result:
                return result
    return None


class RequestHandler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        
        if path == '/' or path == '/index.html':
            self.send_file(os.path.join(STATIC_DIR, 'index.html'), 'text/html')
            return
        elif path == '/style.css':
            self.send_file(os.path.join(STATIC_DIR, 'style.css'), 'text/css')
            return
        elif path == '/app.js':
            self.send_file(os.path.join(STATIC_DIR, 'app.js'), 'application/javascript')
            return
        
        if path.startswith('/api/'):
            self.handle_api_get(path, parsed.query)
            return
        
        self.send_response(404)
        self.end_headers()
    
    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        
        if path.startswith('/api/'):
            content_length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_length).decode('utf-8')
            data = json.loads(body) if body else {}
            self.handle_api_post(path, data)
            return
        
        self.send_response(404)
        self.end_headers()
    
    def do_PUT(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        
        if path.startswith('/api/'):
            content_length = int(self.headers.get('Content-Length', 0))
            body = self.rfile.read(content_length).decode('utf-8')
            data = json.loads(body) if body else {}
            self.handle_api_put(path, data)
            return
        
        self.send_response(404)
        self.end_headers()
    
    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        
        if path.startswith('/api/'):
            self.handle_api_delete(path)
            return
        
        self.send_response(404)
        self.end_headers()
    
    def send_file(self, filepath, content_type):
        if os.path.exists(filepath):
            with open(filepath, 'rb') as f:
                content = f.read()
            self.send_response(200)
            self.send_header('Content-type', content_type + '; charset=utf-8')
            self.send_header('Content-Length', len(content))
            self.end_headers()
            self.wfile.write(content)
        else:
            self.send_response(404)
            self.end_headers()
    
    def send_json(self, data, status=200):
        content = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-type', 'application/json; charset=utf-8')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(content)
    
    def handle_api_get(self, path, query):
        params = urllib.parse.parse_qs(query)
        
        if path == '/api/org':
            data = load_data('org')
            self.send_json(data)
        elif path == '/api/okrs':
            data = load_data('okrs')
            self.send_json(data)
        elif path == '/api/okrs/tree':
            quarter_id = params.get('quarterId', [None])[0]
            okrs_data = load_data('okrs')
            all_okrs = okrs_data.get('items', [])
            if quarter_id:
                filtered_okrs = [o for o in all_okrs if o.get('quarterId') == quarter_id]
            else:
                filtered_okrs = all_okrs
            tree = build_okr_tree(filtered_okrs)
            self.send_json({'tree': tree})
        elif path == '/api/quarters':
            data = load_data('quarters')
            self.send_json(data)
        elif path == '/api/meetings':
            data = load_data('meetings')
            if 'userId' in params:
                user_id = params['userId'][0]
                filtered = [m for m in data['items'] if m.get('managerId') == user_id or m.get('employeeId') == user_id]
                self.send_json({'items': filtered})
            else:
                self.send_json(data)
        elif path == '/api/surveys':
            data = load_data('surveys')
            self.send_json(data)
        elif path == '/api/evaluations':
            data = load_data('evaluations')
            if 'userId' in params:
                user_id = params['userId'][0]
                filtered = [e for e in data['items'] if e.get('employeeId') == user_id or e.get('managerId') == user_id]
                self.send_json({'items': filtered})
            else:
                self.send_json(data)
        else:
            self.send_json({'error': 'Not found'}, 404)
    
    def handle_api_post(self, path, data):
        if path == '/api/org':
            org_data = load_data('org')
            new_item = {
                'id': generate_id(),
                'type': data.get('type'),
                'name': data.get('name'),
                'description': data.get('description', ''),
                'children': [],
                'managerId': data.get('managerId'),
                'parentId': data.get('parentId')
            }
            if data.get('type') == 'person':
                new_item['title'] = data.get('title', '')
                new_item['email'] = data.get('email', '')
            
            if data.get('parentId'):
                parent = self.find_org_item(org_data['items'], data['parentId'])
                if parent:
                    if 'children' not in parent:
                        parent['children'] = []
                    parent['children'].append(new_item)
            else:
                org_data['items'].append(new_item)
            
            save_data('org', org_data)
            self.send_json(new_item)
        
        elif path == '/api/okrs':
            okrs_data = load_data('okrs')
            new_okr = {
                'id': generate_id(),
                'quarterId': data.get('quarterId'),
                'ownerId': data.get('ownerId'),
                'ownerType': data.get('ownerType'),
                'ownerName': data.get('ownerName'),
                'objective': data.get('objective'),
                'keyResults': data.get('keyResults', []),
                'parentOkrId': data.get('parentOkrId'),
                'createdAt': datetime.now().isoformat()
            }
            okrs_data['items'].append(new_okr)
            save_data('okrs', okrs_data)
            self.send_json(new_okr)
        
        elif path == '/api/meetings':
            meetings_data = load_data('meetings')
            new_meeting = {
                'id': generate_id(),
                'managerId': data.get('managerId'),
                'managerName': data.get('managerName'),
                'employeeId': data.get('employeeId'),
                'employeeName': data.get('employeeName'),
                'date': data.get('date'),
                'topics': data.get('topics', []),
                'actionItems': data.get('actionItems', []),
                'notes': data.get('notes', ''),
                'createdAt': datetime.now().isoformat()
            }
            meetings_data['items'].append(new_meeting)
            save_data('meetings', meetings_data)
            self.send_json(new_meeting)
        
        elif path == '/api/surveys':
            surveys_data = load_data('surveys')
            new_survey = {
                'id': generate_id(),
                'name': data.get('name'),
                'description': data.get('description', ''),
                'questions': data.get('questions', []),
                'status': 'active',
                'createdAt': datetime.now().isoformat()
            }
            surveys_data['items'].append(new_survey)
            save_data('surveys', surveys_data)
            self.send_json(new_survey)
        
        elif path == '/api/surveys/respond':
            session_id, session = get_or_create_session(self)
            
            team_id = session.get('team_id')
            if not team_id:
                org_data = load_data('org')
                team_id = find_person_team_id(org_data.get('items', []), 'default_user')
                if not team_id:
                    for item in org_data.get('items', []):
                        if item.get('type') == 'team':
                            team_id = item.get('id')
                            break
                session['team_id'] = team_id
                save_sessions()
            
            surveys_data = load_data('surveys')
            if 'responses' not in surveys_data:
                surveys_data['responses'] = []
            
            survey_id = data.get('surveyId')
            answers = data.get('answers', {})
            
            pulse_responses = []
            for question_idx, score in answers.items():
                pulse_response = {
                    'id': generate_id(),
                    'surveyId': survey_id,
                    'teamId': team_id,
                    'questionId': str(question_idx),
                    'score': int(score),
                    'submittedAt': datetime.now().isoformat()
                }
                pulse_responses.append(pulse_response)
                surveys_data['responses'].append(pulse_response)
            
            save_data('surveys', surveys_data)
            
            self.send_response(200)
            self.send_header('Content-type', 'application/json; charset=utf-8')
            self.send_header('Set-Cookie', f'session_id={session_id}; Path=/; Max-Age=86400')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps({'success': True, 'count': len(pulse_responses)}, ensure_ascii=False).encode('utf-8'))
            return
        
        elif path == '/api/evaluations':
            evaluations_data = load_data('evaluations')
            new_eval = {
                'id': generate_id(),
                'year': data.get('year'),
                'employeeId': data.get('employeeId'),
                'employeeName': data.get('employeeName'),
                'managerId': data.get('managerId'),
                'managerName': data.get('managerName'),
                'status': 'self',
                'selfScores': data.get('selfScores', {}),
                'selfComments': data.get('selfComments', ''),
                'managerScores': {},
                'managerComments': '',
                'hrComments': '',
                'finalScore': None,
                'createdAt': datetime.now().isoformat()
            }
            evaluations_data['items'].append(new_eval)
            save_data('evaluations', evaluations_data)
            self.send_json(new_eval)
        
        else:
            self.send_json({'error': 'Not found'}, 404)
    
    def handle_api_put(self, path, data):
        parts = path.split('/')
        resource = parts[2] if len(parts) > 2 else ''
        item_id = parts[3] if len(parts) > 3 else ''
        
        if resource == 'org' and item_id:
            org_data = load_data('org')
            item = self.find_org_item(org_data['items'], item_id)
            if item:
                item.update(data)
                save_data('org', org_data)
                self.send_json(item)
            else:
                self.send_json({'error': 'Not found'}, 404)
        
        elif resource == 'okrs' and item_id:
            okrs_data = load_data('okrs')
            okr = next((o for o in okrs_data['items'] if o['id'] == item_id), None)
            if okr:
                okr.update(data)
                save_data('okrs', okrs_data)
                self.send_json(okr)
            else:
                self.send_json({'error': 'Not found'}, 404)
        
        elif resource == 'meetings' and item_id:
            meetings_data = load_data('meetings')
            meeting = next((m for m in meetings_data['items'] if m['id'] == item_id), None)
            if meeting:
                meeting.update(data)
                save_data('meetings', meetings_data)
                self.send_json(meeting)
            else:
                self.send_json({'error': 'Not found'}, 404)
        
        elif resource == 'surveys' and item_id:
            surveys_data = load_data('surveys')
            survey = next((s for s in surveys_data['items'] if s['id'] == item_id), None)
            if survey:
                survey.update(data)
                save_data('surveys', surveys_data)
                self.send_json(survey)
            else:
                self.send_json({'error': 'Not found'}, 404)
        
        elif resource == 'evaluations' and item_id:
            evaluations_data = load_data('evaluations')
            evaluation = next((e for e in evaluations_data['items'] if e['id'] == item_id), None)
            if evaluation:
                evaluation.update(data)
                save_data('evaluations', evaluations_data)
                self.send_json(evaluation)
            else:
                self.send_json({'error': 'Not found'}, 404)
        
        else:
            self.send_json({'error': 'Not found'}, 404)
    
    def handle_api_delete(self, path):
        parts = path.split('/')
        resource = parts[2] if len(parts) > 2 else ''
        item_id = parts[3] if len(parts) > 3 else ''
        
        if resource == 'org' and item_id:
            org_data = load_data('org')
            removed = self.remove_org_item(org_data['items'], item_id)
            if removed:
                save_data('org', org_data)
                self.send_json({'success': True})
            else:
                self.send_json({'error': 'Not found'}, 404)
        
        elif resource == 'okrs' and item_id:
            okrs_data = load_data('okrs')
            okrs_data['items'] = [o for o in okrs_data['items'] if o['id'] != item_id]
            save_data('okrs', okrs_data)
            self.send_json({'success': True})
        
        elif resource == 'meetings' and item_id:
            meetings_data = load_data('meetings')
            meetings_data['items'] = [m for m in meetings_data['items'] if m['id'] != item_id]
            save_data('meetings', meetings_data)
            self.send_json({'success': True})
        
        elif resource == 'surveys' and item_id:
            surveys_data = load_data('surveys')
            surveys_data['items'] = [s for s in surveys_data['items'] if s['id'] != item_id]
            save_data('surveys', surveys_data)
            self.send_json({'success': True})
        
        elif resource == 'evaluations' and item_id:
            evaluations_data = load_data('evaluations')
            evaluations_data['items'] = [e for e in evaluations_data['items'] if e['id'] != item_id]
            save_data('evaluations', evaluations_data)
            self.send_json({'success': True})
        
        else:
            self.send_json({'error': 'Not found'}, 404)
    
    def find_org_item(self, items, item_id):
        for item in items:
            if item['id'] == item_id:
                return item
            if item.get('children'):
                found = self.find_org_item(item['children'], item_id)
                if found:
                    return found
        return None
    
    def remove_org_item(self, items, item_id, parent=None):
        for i, item in enumerate(items):
            if item['id'] == item_id:
                items.pop(i)
                return True
            if item.get('children'):
                if self.remove_org_item(item['children'], item_id, item):
                    return True
        return False
    
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        super().end_headers()
    
    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()


if __name__ == '__main__':
    init_data()
    load_sessions()
    with socketserver.TCPServer(("", PORT), RequestHandler) as httpd:
        print(f"Server running at http://localhost:{PORT}")
        print("Press Ctrl+C to stop the server")
        httpd.serve_forever()
