import io
import wave
from unittest.mock import patch
from django.test import TestCase
from django.urls import reverse
from django.core.files.uploadedfile import SimpleUploadedFile
from .models import MeetingAudio

class LiveMeetingTests(TestCase):
    def wav(self):
        f=io.BytesIO()
        with wave.open(f,'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000); w.writeframes(b'\0\0'*16000)
        return SimpleUploadedFile('chunk.wav',f.getvalue(),content_type='audio/wav')
    def test_live_flow(self):
        result=self.client.post(reverse('live_start'),{'title':'Test meeting'})
        self.assertEqual(result.status_code,201)
        urls=result.json(); pk=urls['id']
        with patch('transcription.views.transcribe_live_audio',side_effect=['Hello everyone.','Welcome.']):
            for _ in range(2):
                self.assertEqual(self.client.post(urls['chunk_url'],{'audio':self.wav(),'language':'en'}).status_code,200)
        self.assertEqual(self.client.get(reverse('live_status',args=[pk])).json()['transcription'],'Hello everyone. Welcome.')
        self.assertContains(self.client.get(urls['view_url']),'Hello everyone. Welcome.')
        self.assertEqual(self.client.post(urls['finish_url']).json()['status'],'Completed')
        self.assertEqual(self.client.post(urls['chunk_url'],{'audio':self.wav()}).status_code,409)
    def test_clear_live_view_preserve_saved_text(self):
        urls=self.client.post(reverse('live_start'),{'title':'Live view'}).json()
        with patch('transcription.views.transcribe_live_audio',return_value='Saved sentence.'):
            self.assertEqual(self.client.post(urls['chunk_url'],{'audio':self.wav(),'language':'en','trim_start':'.1','trim_end':'.1'}).json()['text'],'Saved sentence.')
        self.assertContains(self.client.get(urls['view_url']+'?live=1'),'Saved sentence.')
        self.client.post(urls['finish_url'])
        self.assertNotContains(self.client.get(urls['view_url']+'?live=1'),'Saved sentence.')
        self.assertContains(self.client.get(urls['view_url']),'Saved sentence.')
        self.assertEqual(MeetingAudio.objects.get(pk=urls['id']).transcription,'Saved sentence.')

    def test_bad_window_boundary(self):
        urls=self.client.post(reverse('live_start'),{'title':'Invalid window'}).json()
        with patch('transcription.views.transcribe_live_audio') as decode:
            for value in ['nan','inf','-1','2']:
                self.assertEqual(self.client.post(urls['chunk_url'],{'audio':self.wav(),'trim_start':value}).status_code,400)
            decode.assert_not_called()

    def test_prepare(self):
        with patch('transcription.views.prepare_live_model') as prepare:
            self.assertEqual(self.client.post(reverse('live_prepare')).json(),{'ready':True})
            prepare.assert_called_once()

    def test_empty_and_invalid_input(self):
        self.assertEqual(self.client.post(reverse('live_start'),{'title':' '}).status_code,400)
        data=self.client.post(reverse('live_start'),{'title':'Silent meeting'}).json()
        self.assertEqual(self.client.post(data['chunk_url'],{'audio':SimpleUploadedFile('bad.wav',b'bad')}).status_code,400)
        self.assertEqual(self.client.post(data['finish_url']).json()['status'],'No speech detected')
    def test_existing_transcript(self):
        meeting=MeetingAudio.objects.create(title='Old',audio_file='meeting_audio/old.wav',transcription='Existing text',status='Completed')
        self.assertContains(self.client.get(reverse('view_transcription',args=[meeting.pk])),'Existing text')
        self.assertContains(self.client.get(reverse('home')),'Connect Earphone')


class UploadedMeetingTests(TestCase):
    def setUp(self):
        from tempfile import TemporaryDirectory
        from django.test import override_settings
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        media = override_settings(MEDIA_ROOT=folder.name)
        media.enable()
        self.addCleanup(media.disable)

    def test_upload_and_generate_transcript(self):
        response = self.client.get(reverse('home'))
        self.assertContains(response, 'Connect Earphone')
        self.assertContains(response, 'Upload Audio File')
        self.assertContains(response, 'multipart/form-data')
        audio = LiveMeetingTests.wav(self)
        response = self.client.post(reverse('upload_audio'), {'title': 'Recorded meeting', 'audio_file': audio})
        meeting = MeetingAudio.objects.get(title='Recorded meeting')
        self.assertEqual(meeting.status, 'Uploaded')
        self.assertTrue(meeting.audio_file.storage.exists(meeting.audio_file.name))
        url = reverse('view_transcription', args=[meeting.pk])
        self.assertRedirects(response, url)
        self.assertContains(self.client.get(url), 'Generate Transcript')
        events = [{'type':'word','text':'Hello meeting.'}, {'type':'segment','text':'Hello meeting.'}]
        with patch('transcription.views.transcribe_audio_stream', return_value=iter(events)):
            response = self.client.post(url)
            self.assertEqual(response.status_code, 200)
            stream = b''.join(response.streaming_content)
        self.assertIn(b'Transcription saved.', stream)
        meeting.refresh_from_db()
        self.assertEqual(meeting.transcription, 'Hello meeting.')
        self.assertEqual(meeting.status, 'Completed')
        self.assertContains(self.client.get(url), 'Hello meeting.')

    def test_reject_invalid_uploads(self):
        url = reverse('upload_audio')
        for payload in [
            {'title':'Missing audio'},
            {'title':' ', 'audio_file':LiveMeetingTests.wav(self)},
            {'title':'Invalid file', 'audio_file':SimpleUploadedFile('document.txt', b'text')},
            {'title':'Empty audio', 'audio_file':SimpleUploadedFile('empty.wav', b'')},
        ]:
            self.assertRedirects(self.client.post(url, payload), reverse('home'))
        self.assertEqual(MeetingAudio.objects.count(), 0)

class StreamingCaptionTests(TestCase):
    def test_final_captions_saved_once_and_remain_after_stop(self):
        urls=self.client.post(reverse('live_start'),{'title':'Streaming'}).json()
        url=urls['caption_url']
        for _ in range(2):
            self.assertEqual(self.client.post(url,{'text':'How are you?','offset':0}).json()['next_offset'],12)
        self.assertEqual(self.client.post(url,{'text':'I am fine.','offset':12}).status_code,200)
        self.assertEqual(self.client.post(url,{'text':'wrong','offset':0}).status_code,409)
        self.assertEqual(self.client.post(url,{'text':'wrong','offset':999}).status_code,409)
        self.assertEqual(self.client.post(urls['finish_url']).json()['status'],'Completed')
        self.assertEqual(MeetingAudio.objects.get(pk=urls['id']).transcription,'How are you? I am fine.')
        self.assertEqual(self.client.post(url,{'text':'late','offset':23}).status_code,409)
