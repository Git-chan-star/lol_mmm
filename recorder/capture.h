#pragma once
#define NOMINMAX
#define UNICODE
#define _UNICODE
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <d3d11.h>
#include <d3d11_4.h>
#include <mfapi.h>
#include <mfidl.h>
#include <mfreadwrite.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <audioclientactivationparams.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Graphics.Capture.h>
#include <winrt/Windows.Graphics.DirectX.Direct3D11.h>
#include <windows.graphics.capture.interop.h>
#include <windows.graphics.directx.direct3d11.interop.h>
#include <algorithm>
#include <atomic>
#include <filesystem>
#include <thread>
#include <vector>
#include <string>
#include <memory>
#include <cmath>
#include <cstdio>

using namespace winrt;
namespace gc = winrt::Windows::Graphics::Capture;
namespace dx = winrt::Windows::Graphics::DirectX;
namespace fs = std::filesystem;
using std::wstring;
constexpr LONGLONG second = 10000000;
struct Profile {UINT w,h,fps,rate;};
Profile sizing(int quality, int width, int height) {
    MEMORYSTATUSEX ram{sizeof(ram)}; GlobalMemoryStatusEx(&ram);
    SYSTEM_INFO cpu{}; GetSystemInfo(&cpu);
    bool light = quality==1 || (!quality && (cpu.dwNumberOfProcessors<=4 ||
        ram.ullAvailPhys<3ull*1024*1024*1024 || ram.dwMemoryLoad>=85));
    double scale=std::min({1.,(light?960.:1280.)/width,(light?540.:720.)/height});
    return {UINT(width*scale/2)*2,UINT(height*scale/2)*2,
        light?24u:30u,light?2200000u:4000000u};
}
struct AudioReady : implements<AudioReady,IActivateAudioInterfaceCompletionHandler> {
    handle done{CreateEvent(nullptr,TRUE,FALSE,nullptr)};
    com_ptr<IAudioClient> client;
    HRESULT __stdcall ActivateCompleted(IActivateAudioInterfaceAsyncOperation* op) noexcept override {
        HRESULT result=E_FAIL;
        com_ptr<::IUnknown> obj;
        if(SUCCEEDED(op->GetActivateResult(&result,obj.put())) && SUCCEEDED(result) && obj)
            client=obj.try_as<IAudioClient>();
        SetEvent(done.get());
        return S_OK;
    }
};
// Restrict audio to this game process tree. Never fall back to desktop mix or microphone.
struct Audio {
    com_ptr<IAudioClient> client;
    com_ptr<IAudioCaptureClient> input;
    handle ready{CreateEvent(nullptr,FALSE,FALSE,nullptr)};
    void open(DWORD pid) {
        AUDIOCLIENT_ACTIVATION_PARAMS params{};
        params.ActivationType=AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK;
        params.ProcessLoopbackParams={pid,PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE};
        PROPVARIANT options{};
        options.vt=VT_BLOB;
        options.blob={sizeof(params),reinterpret_cast<BYTE*>(&params)};
        auto cb=make_self<AudioReady>();
        com_ptr<IActivateAudioInterfaceAsyncOperation> op;
        check_hresult(ActivateAudioInterfaceAsync(VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,
            __uuidof(IAudioClient),&options,cb.get(),op.put()));
        if(WaitForSingleObject(cb->done.get(),2000)!=WAIT_OBJECT_0 || !cb->client) return;
        client=cb->client;
        WAVEFORMATEX fmt{WAVE_FORMAT_PCM,2,48000,192000,4,16,0};
        check_hresult(client->Initialize(AUDCLNT_SHAREMODE_SHARED,
            AUDCLNT_STREAMFLAGS_LOOPBACK|AUDCLNT_STREAMFLAGS_EVENTCALLBACK|
            AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM,second/4,0,&fmt,nullptr));
        check_hresult(client->SetEventHandle(ready.get()));
        check_hresult(client->GetService(IID_PPV_ARGS(input.put())));
        check_hresult(client->Start());
    }
    ~Audio(){if(client) client->Stop();}
};
com_ptr<IMFMediaType> media(GUID major,GUID sub) {
    com_ptr<IMFMediaType> t;
    check_hresult(MFCreateMediaType(t.put()));
    check_hresult(t->SetGUID(MF_MT_MAJOR_TYPE,major));
    check_hresult(t->SetGUID(MF_MT_SUBTYPE,sub));
    return t;
}
struct Writer {
    com_ptr<IMFSinkWriter> sink;
    DWORD video=0,sound=0;
    void open(const fs::path& path, Profile p, bool audio) {
        com_ptr<IMFAttributes> config;
        check_hresult(MFCreateAttributes(config.put(),2));
        check_hresult(config->SetUINT32(MF_READWRITE_ENABLE_HARDWARE_TRANSFORMS,TRUE));
        check_hresult(MFCreateSinkWriterFromURL(path.c_str(),nullptr,config.get(),sink.put()));
        auto encoded=media(MFMediaType_Video,MFVideoFormat_H264);
        auto raw=media(MFMediaType_Video,MFVideoFormat_NV12);
        for(auto type:{encoded.get(),raw.get()}){
            check_hresult(type->SetUINT32(MF_MT_INTERLACE_MODE,MFVideoInterlace_Progressive));
            check_hresult(MFSetAttributeSize(type,MF_MT_FRAME_SIZE,p.w,p.h));
            check_hresult(MFSetAttributeRatio(type,MF_MT_FRAME_RATE,p.fps,1));
            check_hresult(MFSetAttributeRatio(type,MF_MT_PIXEL_ASPECT_RATIO,1,1));
        }
        check_hresult(encoded->SetUINT32(MF_MT_AVG_BITRATE,p.rate));
        check_hresult(sink->AddStream(encoded.get(),&video));
        check_hresult(sink->SetInputMediaType(video,raw.get(),nullptr));
        if(audio){
            auto aac=media(MFMediaType_Audio,MFAudioFormat_AAC);
            auto pcm=media(MFMediaType_Audio,MFAudioFormat_PCM);
            for(auto type:{aac.get(),pcm.get()}){
                check_hresult(type->SetUINT32(MF_MT_AUDIO_NUM_CHANNELS,2));
                check_hresult(type->SetUINT32(MF_MT_AUDIO_SAMPLES_PER_SECOND,48000));
                check_hresult(type->SetUINT32(MF_MT_AUDIO_BITS_PER_SAMPLE,16));
            }
            check_hresult(aac->SetUINT32(MF_MT_AUDIO_AVG_BYTES_PER_SECOND,16000));
            check_hresult(pcm->SetUINT32(MF_MT_AUDIO_BLOCK_ALIGNMENT,4));
            check_hresult(pcm->SetUINT32(MF_MT_AUDIO_AVG_BYTES_PER_SECOND,192000));
            check_hresult(sink->AddStream(aac.get(),&sound));
            check_hresult(sink->SetInputMediaType(sound,pcm.get(),nullptr));
        }
        check_hresult(sink->BeginWriting());
    }
    void write(DWORD stream, LONGLONG time, LONGLONG duration, const BYTE* data,
               UINT width,UINT rows=1,UINT pitch=0) {
        com_ptr<IMFSample> sample;
        com_ptr<IMFMediaBuffer> buffer;
        check_hresult(MFCreateSample(sample.put()));
        check_hresult(MFCreateMemoryBuffer(width*rows,buffer.put()));
        BYTE* out;
        check_hresult(buffer->Lock(&out,nullptr,nullptr));
        if(data) for(UINT i=0;i<rows;++i) memcpy(out+i*width,data+i*pitch,width);
        else memset(out,0,width*rows);
        check_hresult(buffer->Unlock());
        check_hresult(buffer->SetCurrentLength(width*rows));
        check_hresult(sample->AddBuffer(buffer.get()));
        check_hresult(sample->SetSampleTime(time));
        check_hresult(sample->SetSampleDuration(duration));
        check_hresult(sink->WriteSample(stream,sample.get()));
    }
    void close(){
        auto s=std::move(sink);
        if(s) check_hresult(s->Finalize());
    }
    ~Writer(){if(sink) sink->Finalize();}
};

// D3D11 does scaling and colour conversion before copying the smaller NV12 image.
struct Scaler {
    com_ptr<ID3D11Device> gpu;
    com_ptr<ID3D11DeviceContext> ctx;
    com_ptr<ID3D11VideoDevice> vd;
    com_ptr<ID3D11VideoContext> vc;
    com_ptr<ID3D11VideoProcessorEnumerator> enumerator;
    com_ptr<ID3D11VideoProcessor> processor;
    com_ptr<ID3D11Texture2D> source,target,staging;
    com_ptr<ID3D11VideoProcessorInputView> input;
    com_ptr<ID3D11VideoProcessorOutputView> output;
    void init(UINT w,UINT h,Profile p) {
        check_hresult(D3D11CreateDevice(nullptr,D3D_DRIVER_TYPE_HARDWARE,nullptr,
            D3D11_CREATE_DEVICE_BGRA_SUPPORT|D3D11_CREATE_DEVICE_VIDEO_SUPPORT,
            nullptr,0,D3D11_SDK_VERSION,gpu.put(),nullptr,ctx.put()));
        if(auto mt=ctx.try_as<ID3D11Multithread>())mt->SetMultithreadProtected(TRUE);
        vd=gpu.as<ID3D11VideoDevice>(); vc=ctx.as<ID3D11VideoContext>();
        D3D11_VIDEO_PROCESSOR_CONTENT_DESC desc{};
        desc.InputFrameFormat=D3D11_VIDEO_FRAME_FORMAT_PROGRESSIVE;
        desc.InputFrameRate=desc.OutputFrameRate={p.fps,1};
        desc.InputWidth=w;desc.InputHeight=h;desc.OutputWidth=p.w;desc.OutputHeight=p.h;
        desc.Usage=D3D11_VIDEO_USAGE_PLAYBACK_NORMAL;
        check_hresult(vd->CreateVideoProcessorEnumerator(&desc,enumerator.put()));
        check_hresult(vd->CreateVideoProcessor(enumerator.get(),0,processor.put()));
        D3D11_TEXTURE2D_DESC t{w,h,1,1,DXGI_FORMAT_B8G8R8A8_UNORM,{1,0},D3D11_USAGE_DEFAULT,D3D11_BIND_RENDER_TARGET};
        check_hresult(gpu->CreateTexture2D(&t,nullptr,source.put()));
        D3D11_VIDEO_PROCESSOR_INPUT_VIEW_DESC in{};
        in.ViewDimension=D3D11_VPIV_DIMENSION_TEXTURE2D;
        check_hresult(vd->CreateVideoProcessorInputView(source.get(),enumerator.get(),&in,input.put()));
        t.Width=p.w;t.Height=p.h;t.Format=DXGI_FORMAT_NV12;
        check_hresult(gpu->CreateTexture2D(&t,nullptr,target.put()));
        D3D11_VIDEO_PROCESSOR_OUTPUT_VIEW_DESC out{};
        out.ViewDimension=D3D11_VPOV_DIMENSION_TEXTURE2D;
        check_hresult(vd->CreateVideoProcessorOutputView(target.get(),enumerator.get(),&out,output.put()));
        t.BindFlags=0;t.CPUAccessFlags=D3D11_CPU_ACCESS_READ;t.Usage=D3D11_USAGE_STAGING;
        check_hresult(gpu->CreateTexture2D(&t,nullptr,staging.put()));
        vc->VideoProcessorSetStreamAutoProcessingMode(processor.get(),0,FALSE);
    }
    void send(Writer& writer, Profile p,LONGLONG time,LONGLONG duration) {
        D3D11_VIDEO_PROCESSOR_STREAM stream{};
        stream.Enable=TRUE; stream.pInputSurface=input.get();
        check_hresult(vc->VideoProcessorBlt(processor.get(),output.get(),0,1,&stream));
        ctx->CopyResource(staging.get(),target.get());
        D3D11_MAPPED_SUBRESOURCE map{};
        check_hresult(ctx->Map(staging.get(),0,D3D11_MAP_READ,0,&map));
        try {writer.write(writer.video,time,duration,(BYTE*)map.pData,p.w,p.h*3/2,map.RowPitch);}
        catch(...){ctx->Unmap(staging.get(),0);throw;}
        ctx->Unmap(staging.get(),0);
    }
};


using namespace std::chrono;
struct Job {
    HWND window{};
    DWORD pid{};
    fs::path path;
    int quality{};
    bool wantAudio{},hasAudio{},spaceLow{},resized{},diagnostic{};
    Profile profile{};
    std::atomic<bool> stop{},started{},done{};
    std::atomic<unsigned> seconds{};
    unsigned frames{};
    HRESULT error=S_OK;
    const wchar_t* step=L"초기화";
    bool sameWindow(){
        DWORD id{};
        return GetWindowThreadProcessId(window,&id) && id==pid;
    }
    bool room(){
        ULARGE_INTEGER free{};
        return GetDiskFreeSpaceExW(path.parent_path().c_str(),&free,nullptr,nullptr)
            && free.QuadPart>512ull*1024*1024;
    }
    void capture(){
        if(!room()){spaceLow=true;return;}
        step=L"Windows 캡처 지원 확인";
        if(!gc::GraphicsCaptureSession::IsSupported() || !sameWindow())throw_hresult(E_NOTIMPL);
        step=L"Windows 캡처 초기화";
        auto factory=get_activation_factory<gc::GraphicsCaptureItem,IGraphicsCaptureItemInterop>();
        gc::GraphicsCaptureItem item{nullptr};
        step=L"게임 창 연결";
        check_hresult(factory->CreateForWindow(window,guid_of<gc::GraphicsCaptureItem>(),put_abi(item)));
        auto size=item.Size();
        if(size.Width<320 || size.Height<180)throw_hresult(E_INVALIDARG);
        profile=sizing(quality,size.Width,size.Height);
        step=L"그래픽 장치 준비";
        Scaler scale;
        scale.init(size.Width,size.Height,profile);
        auto dxgi=scale.gpu.as<IDXGIDevice>();
        com_ptr<::IInspectable> inspectable;
        check_hresult(CreateDirect3D11DeviceFromDXGIDevice(dxgi.get(),inspectable.put()));
        auto device=inspectable.as<dx::Direct3D11::IDirect3DDevice>();
        auto pool=gc::Direct3D11CaptureFramePool::CreateFreeThreaded(device,
            dx::DirectXPixelFormat::B8G8R8A8UIntNormalized,2,size);
        auto session=pool.CreateCaptureSession(item);
        if(auto pacing=session.try_as<gc::IGraphicsCaptureSession5>()){
            try {pacing.MinUpdateInterval(winrt::Windows::Foundation::TimeSpan{second/profile.fps});}
            catch(const hresult_error&){} // Frame scheduling below also works on older builds.
        }
        step=L"게임 소리 연결";
        Audio audio;
        if(wantAudio && sameWindow()){
            try { audio.open(pid);hasAudio=bool(audio.input); }catch(...) {hasAudio=false;}
        }
        step=L"MP4 저장 준비";
        Writer writer;
        writer.open(path,profile,hasAudio);
        step=L"게임 화면 캡처";
        if(!sameWindow()||stop)return;
        session.StartCapture();
        auto start=steady_clock::now();
        LONGLONG tick=second/profile.fps, next=0, audioEnd=0;
        UINT lastCheck=0;
        bool haveImage=false;
        while(!stop && sameWindow()){
            auto elapsed=[&]{return duration_cast<duration<LONGLONG,std::ratio<1,10000000>>>(steady_clock::now()-start).count();};
            LONGLONG now=elapsed();
            if(diagnostic && haveImage && now>=3*second)break;
            if(now<next){Sleep(DWORD(std::clamp<LONGLONG>((next-now)/10000,1,8)));continue;}
            if(seconds.load()>=lastCheck+5){
                if(!room()){spaceLow=true;break;}
                lastCheck=seconds.load();
            }
            if(hasAudio) {
                for(int i=0;i<40;++i){
                    UINT count=0;BYTE* data=nullptr;DWORD flags=0;
                    HRESULT hr=audio.input->GetBuffer(&data,&count,&flags,nullptr,nullptr);
                    if(hr==AUDCLNT_S_BUFFER_EMPTY || FAILED(hr))break;
                    if(count && haveImage){
                        LONGLONG dt=second*count/48000;
                        audioEnd=std::max(audioEnd,now-second/12);
                        writer.write(writer.sound,audioEnd,dt,
                            flags&AUDCLNT_BUFFERFLAGS_SILENT?nullptr:data,count*4);
                        audioEnd+=dt;
                    }
                    audio.input->ReleaseBuffer(count);
                }
            }
            auto frame=pool.TryGetNextFrame();
            if(frame) {
                auto latest=pool.TryGetNextFrame();
                if(latest){frame.Close(); frame=std::move(latest);}
                auto actual=frame.ContentSize();
                if(actual.Width!=size.Width||actual.Height!=size.Height){
                    frame.Close();
                    if(!IsIconic(window)){resized=true;break;}
                }else{
                    auto access=frame.Surface().as<::Windows::Graphics::DirectX::Direct3D11::IDirect3DDxgiInterfaceAccess>();
                    com_ptr<ID3D11Texture2D> tex;
                    check_hresult(access->GetInterface(IID_PPV_ARGS(tex.put())));
                    scale.ctx->CopyResource(scale.source.get(),tex.get());
                    frame.Close();
                    if(!haveImage){start=steady_clock::now();now=0;haveImage=true;}
                }
            }
            if(!haveImage && now>second*10)throw_hresult(HRESULT_FROM_WIN32(ERROR_TIMEOUT));
            if(haveImage){
                scale.send(writer,profile,now,tick);
                ++frames; started=true;
            }
            seconds=unsigned(now/second);
            next=std::max(next+tick,now+tick/2);
        }
        session.Close();pool.Close();
        step=L"MP4 마무리";
        writer.close();
    }
    void run() noexcept {
        try{
            init_apartment(apartment_type::multi_threaded);
            capture();
            uninit_apartment();
        }catch(...){error=to_hresult();}
        done=true;
    }
};

