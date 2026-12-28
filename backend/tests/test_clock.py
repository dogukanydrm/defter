from copy import deepcopy
from uuid import uuid4
from test_api import mutation
from test_sync import push

def test_incorrect_wall_clock_cannot_dominate_logical_revision(client):
    a=mutation();a['logicalTime']=1;a['payload']['updatedAt']=8000000000000
    push(client,a)
    b=deepcopy(a);b.update(mutationId=str(uuid4()),deviceId=str(uuid4()),logicalTime=2,baseVersion=1)
    b['payload'].update(updatedAt=1,body='Correct causal edit despite 1970 clock')
    ack=push(client,b)[0]
    assert ack['won'] and ack['note']['payload']['body'].startswith('Correct')
    old=deepcopy(a);old['mutationId']=str(uuid4());old['payload']['updatedAt']=8999999999999
    assert not push(client,old)[0]['won']
