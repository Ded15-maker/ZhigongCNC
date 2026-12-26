"""Fixed HTTPS destinations. A request never follows a redirect or retries elsewhere."""
import http.client
import json
import re
import ssl
from urllib.parse import urlsplit

SERVICES = {
    "gemini": ("Google Gemini", "https://generativelanguage.googleapis.com/v1beta", "gemini-3.1-pro-preview"),
    "deepseek": ("DeepSeek", "https://api.deepseek.com", "deepseek-flash"),
    "openai": ("OpenAI", "https://api.openai.com/v1", "gpt-5.4-mini"),
    "bailian": ("阿里云百炼 · 北京", "https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen3-vl-plus"),
}

def build(service, model, key, system, text, image='', test=False):
    url = urlsplit(SERVICES[service][1])
    headers = {'Content-Type':'application/json'}
    if image:
        if service=="deepseek" and model.lower()=="deepseek-v4-pro":
            raise ValueError("DeepSeek V4 Pro 不接收图像。请改选 deepseek-flash 或取消附图。")
        if len(image)>9_000_000 or not re.fullmatch(r'data:image/(png|jpeg);base64,[a-zA-Z0-9+/=]+',image):
            raise ValueError('仅支持 PNG 或 JPEG 图像，请缩小图纸后重试。')
        mime, data = image[5:].split(';base64,')
    if service=='gemini':
        path = f'{url.path}/models/{model}:generateContent'
        headers['x-goog-api-key']=key
        parts=[{'inlineData':{'mimeType':mime,'data':data}}] if image else []
        parts.append({'text':text})
        payload={'contents':[{'role':'user','parts':parts}],
                 'generationConfig':{'maxOutputTokens':2048 if test else 12288}}
        if system:
            payload['systemInstruction']={'parts':[{'text':system}]}
            payload['generationConfig']['responseMimeType']='application/json'
    else:
        path=url.path+'/chat/completions'
        headers['Authorization']='Bearer '+key
        parts=[{'type':'text','text':text}]
        if image:parts.append({'type':'image_url','image_url':{'url':image}})
        messages=[{'role':'system','content':system}] if system else []
        messages.append({'role':'user','content':parts if image else text})
        payload={'model':model,'messages':messages,'stream':False}
        if service=='openai':
            payload.update(store=False,max_completion_tokens=1024 if test else 10000)
        elif service=='deepseek':
            payload['max_tokens']=128 if test else 16384
            if test:payload['thinking']={'type':'disabled'}
            else:payload['response_format']={'type':'json_object'}
        else:
            payload['max_tokens']=512 if test else 6000
            if model.startswith(('qwen3-vl','qwen3.5','qwen3.6','qwen3.7','qwen3.8')):
                payload['enable_thinking']=False
    return url.hostname,path,headers,payload

def extract(service,body):
    try:
        response=json.loads(body)
        if service=='gemini':
            item=response['candidates'][0]
            if item.get('finishReason')!='STOP':raise TypeError()
            raw=''.join(p.get('text','') for p in item['content']['parts'] if not p.get('thought'))
        else:
            choice=response['choices'][0]
            if choice.get('finish_reason')!='stop' or choice['message'].get('refusal'):raise TypeError()
            raw=choice['message']['content']
        if not isinstance(raw,str) or not raw.strip():raise TypeError()
        return raw.strip()
    except (ValueError,TypeError,AttributeError,IndexError,KeyError):
        raise ValueError('模型回复为空、拒绝或未完成，本步骤没有可用结果。') from None

def send(service,model,key,system,text,image='',test=False):
    host,path,headers,payload=build(service,model,key,system,text,image,test)
    connection=http.client.HTTPSConnection(host,timeout=50 if test else 180,context=ssl.create_default_context())
    try:
        connection.request('POST',path,body=json.dumps(payload,ensure_ascii=False).encode(),headers=headers)
        response=connection.getresponse()
        if response.status!=200:
            reason={400:'请检查模型、区域、图片支持以及账户数据保留条件。',401:'密钥无效或已失效。',402:'余额不足。',
                    403:'无调用权限，请核对密钥、地域和模型权限。',404:'模型不存在或未开放，请核对模型 ID。',
                    413:'内容过大，请缩小图片或精简输入。',429:'调用频率或额度受限。',529:'模型暂时繁忙。'}
            raise ValueError(f'HTTP {response.status} · '+reason.get(response.status,'服务商请求失败，未自动重试。'))
        body=response.read(2_000_001)
        if len(body)>2_000_000:raise ValueError('模型回复过长。')
    except (OSError,http.client.HTTPException):
        raise ValueError('请求超时或连接失败。未自动重试，已发送的请求仍可能计费。') from None
    finally:
        connection.close()
    return extract(service,body).replace(key,'[密钥已隐藏]')
